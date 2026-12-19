import crypto from "node:crypto";
import { StepStatus, VisitStatus, VisitType } from "@prisma/client";
import type { AuthenticatedStaff } from "@/lib/auth";
import { wallClockNow } from "@/lib/clock";
import { getDb } from "@/lib/db";
import {
  calculateEtaRange,
  recommendPatientOrder,
  type EngineTask,
} from "@/lib/engine";
import { getEnv } from "@/lib/env";
import { ApiError } from "@/lib/security/http";
import { generatePublicToken, hashPublicToken } from "@/lib/security/tokens";
import { loadEngineSnapshot } from "@/server/domain-mappers";
import { getOperationalContext } from "./clockService";
import { runLazyReconcile } from "./reconcileService";

function generatePublicCode(prefix: string): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(6);
  let suffix = "";
  for (let i = 0; i < 6; i += 1) {
    suffix += chars[bytes[i]! % chars.length]!;
  }
  return `${prefix}-${suffix}`;
}

/**
 * Validates that a set of dependency edges forms a Directed Acyclic Graph (no self-loops or cycles).
 */
export function assertAcyclicDependencies(
  nodes: ReadonlyArray<string>,
  edges: ReadonlyArray<{ from: string; to: string }>,
): void {
  const nodeSet = new Set(nodes);
  const adjacency = new Map<string, string[]>();
  for (const n of nodes) adjacency.set(n, []);

  for (const edge of edges) {
    if (edge.from === edge.to) {
      throw new ApiError(400, "CYCLIC_DEPENDENCY", "A step cannot depend on itself.");
    }
    if (!nodeSet.has(edge.from) || !nodeSet.has(edge.to)) {
      throw new ApiError(
        400,
        "INVALID_DEPENDENCY",
        "Dependency references an unknown step key.",
      );
    }
    adjacency.get(edge.from)!.push(edge.to);
  }

  const state = new Map<string, 0 | 1 | 2>(); // 0=unvisited, 1=visiting, 2=done
  function dfs(node: string): void {
    state.set(node, 1);
    for (const next of adjacency.get(node) ?? []) {
      const nextState = state.get(next) ?? 0;
      if (nextState === 1) {
        throw new ApiError(
          400,
          "CYCLIC_DEPENDENCY",
          "Step dependencies must not contain cycles.",
        );
      }
      if (nextState === 0) dfs(next);
    }
    state.set(node, 2);
  }

  for (const node of nodes) {
    if ((state.get(node) ?? 0) === 0) dfs(node);
  }
}

export async function listPatients(params: {
  search?: string;
  skip: number;
  pageSize: number;
  demoScopeOnly?: boolean;
}) {
  const db = getDb();
  const context = await getOperationalContext(db);
  const where = {
    ...(params.demoScopeOnly && context.activeRunId
      ? { simulationRunId: context.activeRunId }
      : {}),
    ...(params.search
      ? {
          OR: [
            { publicCode: { contains: params.search, mode: "insensitive" as const } },
            { displayName: { contains: params.search, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    db.patient.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: params.skip,
      take: params.pageSize,
      include: {
        visits: {
          orderBy: { createdAt: "desc" },
          take: 3,
          include: {
            steps: {
              include: { testType: true },
              orderBy: { createdAt: "asc" },
            },
            statusTokens: {
              where: { revokedAt: null },
              select: { id: true },
              take: 1,
            },
          },
        },
      },
    }),
    db.patient.count({ where }),
  ]);

  return { items, total };
}

export async function createPatient(
  input: { displayName: string; phone?: string },
  actor: AuthenticatedStaff,
) {
  const db = getDb();
  const context = await getOperationalContext(db);

  const patient = await db.$transaction(async (tx) => {
    const created = await tx.patient.create({
      data: {
        publicCode: generatePublicCode("PT"),
        displayName: input.displayName,
        phone: input.phone ?? null,
        simulationRunId: context.mode === "DEMO" ? context.activeRunId : null,
      },
    });
    await tx.eventLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        entityType: "Patient",
        entityId: created.id,
        eventType: "PATIENT_CREATED",
        reason: "Fictional patient registered",
        metadata: { publicCode: created.publicCode },
        occurredAt: context.operationalNow,
        simulationRunId: context.activeRunId,
      },
    });
    return created;
  });

  return patient;
}

export async function createVisitWithSteps(
  input: {
    patientId: string;
    type: "APPOINTMENT" | "WALK_IN";
    appointmentAt?: string;
    checkInNow: boolean;
    steps: Array<{ localKey: string; testTypeCode: string; dependsOnKeys: string[] }>;
  },
  actor: AuthenticatedStaff,
) {
  const db = getDb();
  const context = await getOperationalContext(db);

  if (input.type === "APPOINTMENT" && !input.appointmentAt) {
    throw new ApiError(
      400,
      "MISSING_APPOINTMENT_TIME",
      "appointmentAt is required for APPOINTMENT visits.",
    );
  }

  const localKeys = input.steps.map((s) => s.localKey);
  if (new Set(localKeys).size !== localKeys.length) {
    throw new ApiError(400, "DUPLICATE_STEP_KEY", "Step localKey values must be unique.");
  }

  const edges = input.steps.flatMap((s) =>
    s.dependsOnKeys.map((dep) => ({ from: s.localKey, to: dep })),
  );
  assertAcyclicDependencies(localKeys, edges);

  const result = await db.$transaction(async (tx) => {
    const patient = await tx.patient.findUnique({ where: { id: input.patientId } });
    if (!patient) {
      throw new ApiError(404, "PATIENT_NOT_FOUND", "Patient not found.");
    }

    const testTypes = await tx.testType.findMany({
      where: {
        code: { in: input.steps.map((s) => s.testTypeCode) },
        active: true,
      },
    });
    const testByCode = new Map(testTypes.map((t) => [t.code, t]));
    for (const s of input.steps) {
      if (!testByCode.has(s.testTypeCode)) {
        throw new ApiError(
          400,
          "INVALID_TEST_TYPE",
          `Unknown test type code: ${s.testTypeCode}`,
        );
      }
    }

    const appointmentAtDate = input.appointmentAt
      ? new Date(input.appointmentAt)
      : null;
    const isCheckedIn = input.checkInNow;
    const arrivedAt = isCheckedIn ? context.operationalNow : null;

    // Late-appointment check on immediate check-in
    const policyRow = await tx.policyConfig.findUnique({ where: { key: "active" } });
    const graceMin =
      policyRow?.values &&
      typeof policyRow.values === "object" &&
      "appointmentGraceMinutes" in policyRow.values &&
      typeof policyRow.values.appointmentGraceMinutes === "number"
        ? policyRow.values.appointmentGraceMinutes
        : 15;
    const convertedToWalkInAt =
      isCheckedIn &&
      input.type === "APPOINTMENT" &&
      appointmentAtDate &&
      context.operationalNow.getTime() >
        appointmentAtDate.getTime() + graceMin * 60_000
        ? context.operationalNow
        : null;

    const visit = await tx.visit.create({
      data: {
        publicRef: generatePublicCode("V"),
        patientId: patient.id,
        visitDay: context.dayKey,
        type: input.type === "APPOINTMENT" ? VisitType.APPOINTMENT : VisitType.WALK_IN,
        appointmentAt: appointmentAtDate,
        arrivedAt,
        checkedInAt: arrivedAt,
        convertedToWalkInAt,
        status: isCheckedIn ? VisitStatus.CHECKED_IN : VisitStatus.REGISTERED,
        simulationRunId: context.mode === "DEMO" ? context.activeRunId : null,
      },
    });

    const idByLocalKey = new Map<string, string>();
    for (const step of input.steps) {
      const testType = testByCode.get(step.testTypeCode)!;
      const hasDeps = step.dependsOnKeys.length > 0;
      const status =
        isCheckedIn && !hasDeps ? StepStatus.READY : StepStatus.BLOCKED;
      const eligibleSince = isCheckedIn && !hasDeps ? context.operationalNow : null;

      const created = await tx.visitStep.create({
        data: {
          visitId: visit.id,
          testTypeId: testType.id,
          status,
          eligibleSince,
          simulationRunId: context.mode === "DEMO" ? context.activeRunId : null,
        },
      });
      idByLocalKey.set(step.localKey, created.id);
    }

    for (const step of input.steps) {
      const visitStepId = idByLocalKey.get(step.localKey)!;
      for (const depKey of step.dependsOnKeys) {
        const dependsOnStepId = idByLocalKey.get(depKey)!;
        await tx.stepDependency.create({
          data: { visitStepId, dependsOnStepId },
        });
      }
    }

    await tx.eventLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        entityType: "Visit",
        entityId: visit.id,
        eventType: "VISIT_CREATED",
        reason: isCheckedIn ? "Visit created and checked in" : "Visit registered",
        metadata: {
          publicRef: visit.publicRef,
          type: visit.type,
          stepCount: input.steps.length,
          convertedLate: convertedToWalkInAt !== null,
        },
        occurredAt: context.operationalNow,
        simulationRunId: context.activeRunId,
      },
    });

    return tx.visit.findUnique({
      where: { id: visit.id },
      include: {
        patient: { select: { id: true, publicCode: true, displayName: true } },
        steps: {
          include: { testType: true, dependencies: true },
        },
      },
    });
  });

  return result;
}

export async function checkInVisit(
  visitId: string,
  actor: AuthenticatedStaff,
  rebookToWalkIn = false,
) {
  const db = getDb();
  const context = await getOperationalContext(db);

  return db.$transaction(async (tx) => {
    const visit = await tx.visit.findUnique({
      where: { id: visitId },
      include: { steps: { include: { dependencies: true } } },
    });
    if (!visit) {
      throw new ApiError(404, "VISIT_NOT_FOUND", "Visit not found.");
    }
    if (visit.status === VisitStatus.CANCELLED || visit.status === VisitStatus.COMPLETED) {
      throw new ApiError(
        409,
        "INVALID_TRANSITION",
        "Cannot check in a completed or cancelled visit.",
      );
    }

    const { policy } = await loadEngineSnapshot(tx, context.dayKey);
    const isLate =
      visit.type === VisitType.APPOINTMENT &&
      visit.appointmentAt !== null &&
      context.operationalNow.getTime() >
        visit.appointmentAt.getTime() + policy.appointmentGraceMinutes * 60_000;

    const convertedAt =
      isLate || rebookToWalkIn ? context.operationalNow : visit.convertedToWalkInAt;

    const updated = await tx.visit.update({
      where: { id: visit.id },
      data: {
        status:
          visit.status === VisitStatus.REGISTERED
            ? VisitStatus.CHECKED_IN
            : visit.status,
        arrivedAt: visit.arrivedAt ?? context.operationalNow,
        checkedInAt: visit.checkedInAt ?? context.operationalNow,
        convertedToWalkInAt: convertedAt,
      },
    });

    const completedSet = new Set(
      visit.steps.filter((s) => s.status === StepStatus.COMPLETED).map((s) => s.id),
    );
    for (const step of visit.steps) {
      if (step.status !== StepStatus.BLOCKED) continue;
      const depsDone = step.dependencies.every((d) =>
        completedSet.has(d.dependsOnStepId),
      );
      if (depsDone) {
        await tx.visitStep.update({
          where: { id: step.id },
          data: {
            status: StepStatus.READY,
            eligibleSince: context.operationalNow,
            version: { increment: 1 },
          },
        });
      }
    }

    await tx.eventLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        entityType: "Visit",
        entityId: visit.id,
        eventType: isLate ? "APPOINTMENT_CHECKED_IN_LATE" : "VISIT_CHECKED_IN",
        reason: isLate
          ? "Checked in after appointment grace window; converted to walk-in priority"
          : "Patient checked in at reception",
        metadata: { publicRef: visit.publicRef, isLate },
        occurredAt: context.operationalNow,
        simulationRunId: context.activeRunId,
      },
    });

    return updated;
  });
}

export async function issueOrRegeneratePublicStatusToken(
  visitId: string,
  actor: AuthenticatedStaff,
): Promise<{ rawToken: string; expiresAt: Date; publicRef: string }> {
  const db = getDb();
  const context = await getOperationalContext(db);
  const env = getEnv();
  const nowWall = wallClockNow();
  const expiresAt = new Date(
    nowWall.getTime() + env.PUBLIC_TOKEN_TTL_HOURS * 60 * 60 * 1000,
  );
  const rawToken = generatePublicToken();
  const tokenHash = hashPublicToken(rawToken);

  const visit = await db.$transaction(async (tx) => {
    const found = await tx.visit.findUnique({ where: { id: visitId } });
    if (!found) {
      throw new ApiError(404, "VISIT_NOT_FOUND", "Visit not found.");
    }

    // Revoke any existing active tokens for this visit so only one link is active.
    await tx.publicStatusToken.updateMany({
      where: { visitId, revokedAt: null },
      data: { revokedAt: nowWall },
    });

    await tx.publicStatusToken.create({
      data: {
        visitId,
        tokenHash,
        expiresAt,
      },
    });

    await tx.eventLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        entityType: "Visit",
        entityId: visitId,
        eventType: "PUBLIC_STATUS_TOKEN_ISSUED",
        reason: "Patient live status token generated/regenerated",
        metadata: { expiresAt: expiresAt.toISOString() },
        occurredAt: context.operationalNow,
        simulationRunId: context.activeRunId,
      },
    });

    return found;
  });

  return { rawToken, expiresAt, publicRef: visit.publicRef };
}

export async function revokePublicStatusTokens(
  visitId: string,
  actor: AuthenticatedStaff,
): Promise<void> {
  const db = getDb();
  const context = await getOperationalContext(db);
  const nowWall = wallClockNow();

  await db.$transaction(async (tx) => {
    await tx.publicStatusToken.updateMany({
      where: { visitId, revokedAt: null },
      data: { revokedAt: nowWall },
    });

    await tx.eventLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        entityType: "Visit",
        entityId: visitId,
        eventType: "PUBLIC_STATUS_TOKEN_REVOKED",
        reason: "Patient status link revoked by staff",
        occurredAt: context.operationalNow,
        simulationRunId: context.activeRunId,
      },
    });
  });
}

export interface PublicStatusResponse {
  publicRef: string;
  stage: "WAITING" | "CALLED" | "IN_PROGRESS" | "COMPLETED" | "BLOCKED";
  etaDisplay: string;
  etaLowerMinutes: number | null;
  etaUpperMinutes: number | null;
  etaUnavailableReason: string | null;
  limitedHistory: boolean;
  nextStepInstruction: string;
  updatedAt: string;
}

/**
 * Resolves a public read-only status token with strict field allowlist (PRD 3.4 & 17.4).
 * Token expiry uses REAL wall-clock time — advancing simulated clock NEVER expires tokens.
 * Invalid, expired, and revoked tokens ALL return an identical generic 404.
 */
export async function resolvePublicStatusByToken(
  rawToken: string,
): Promise<PublicStatusResponse> {
  if (!rawToken || rawToken.length < 20 || rawToken.length > 128) {
    throw new ApiError(404, "NOT_FOUND", "Status link not found.");
  }

  const db = getDb();
  const tokenHash = hashPublicToken(rawToken);
  const nowWall = wallClockNow();

  const tokenRecord = await db.publicStatusToken.findUnique({
    where: { tokenHash },
    include: {
      visit: {
        select: { id: true, publicRef: true, visitDay: true, status: true },
      },
    },
  });

  // Identical generic 404 for unknown, revoked, or wall-clock-expired tokens.
  if (
    !tokenRecord ||
    tokenRecord.revokedAt !== null ||
    nowWall.getTime() >= tokenRecord.expiresAt.getTime()
  ) {
    throw new ApiError(404, "NOT_FOUND", "Status link not found.");
  }

  const { context } = await runLazyReconcile(db);
  const snapshot = await loadEngineSnapshot(
    db,
    tokenRecord.visit.visitDay,
    context.mode === "DEMO" ? context.activeRunId : undefined,
  );

  const visitTasks = snapshot.engineTasks.filter(
    (t) => t.visitId === tokenRecord.visit.id,
  );

  if (
    tokenRecord.visit.status === "COMPLETED" ||
    visitTasks.every((t) => t.status === "COMPLETED")
  ) {
    return {
      publicRef: tokenRecord.visit.publicRef,
      stage: "COMPLETED",
      etaDisplay: "All steps completed",
      etaLowerMinutes: 0,
      etaUpperMinutes: 0,
      etaUnavailableReason: null,
      limitedHistory: false,
      nextStepInstruction: "Your scheduled services for this visit are complete.",
      updatedAt: context.operationalNow.toISOString(),
    };
  }

  const routed = recommendPatientOrder(
    visitTasks,
    snapshot.engineResources,
    context.operationalNow.getTime(),
    snapshot.policy,
    snapshot.durationStats,
  );

  const primary = routed[0] ?? null;
  const primaryTask: EngineTask | undefined = primary
    ? visitTasks.find((t) => t.id === primary.taskId)
    : undefined;

  let stage: PublicStatusResponse["stage"] = "WAITING";
  if (primaryTask?.status === "CALLED") stage = "CALLED";
  else if (primaryTask?.status === "IN_PROGRESS") stage = "IN_PROGRESS";
  else if (primary?.status === "BLOCKED_DEPENDENCY") stage = "BLOCKED";
  else stage = "WAITING";

  let etaDisplay = "ETA unavailable";
  let etaLowerMinutes: number | null = null;
  let etaUpperMinutes: number | null = null;
  let etaUnavailableReason: string | null = null;
  let limitedHistory = false;

  if (stage === "CALLED" || stage === "IN_PROGRESS") {
    etaDisplay = stage === "CALLED" ? "Now — please proceed" : "In progress";
    etaLowerMinutes = 0;
    etaUpperMinutes = 0;
  } else if (primaryTask) {
    // Include tasks eligible ahead of primaryTask (for its compatible category)
    const tasksAhead = snapshot.engineTasks.filter(
      (t) =>
        t.id !== primaryTask.id &&
        t.requiredCategory === primaryTask.requiredCategory &&
        (t.status === "READY" || t.status === "WAITING") &&
        (t.eligibleSinceMs ?? Number.POSITIVE_INFINITY) <
          (primaryTask.eligibleSinceMs ?? Number.POSITIVE_INFINITY),
    );
    const predTasks = visitTasks.filter((t) =>
      primaryTask.dependencyStepIds.includes(t.id),
    );
    const eta = calculateEtaRange(
      primaryTask,
      tasksAhead,
      snapshot.engineResources,
      snapshot.durationStats,
      context.operationalNow.getTime(),
      snapshot.policy,
      { predecessorTasks: predTasks },
    );

    if (eta.unavailable) {
      etaDisplay = eta.displayText;
      etaUnavailableReason = eta.reason;
      limitedHistory = eta.limitedHistory;
    } else {
      etaDisplay = eta.displayText;
      etaLowerMinutes = eta.lowerMinutes;
      etaUpperMinutes = eta.upperMinutes;
      limitedHistory = eta.limitedHistory;
    }
  }

  // STRICT ALLOWLIST — never return name, phone, DOB, urgency reason, staff notes, or other patients.
  return {
    publicRef: tokenRecord.visit.publicRef,
    stage,
    etaDisplay,
    etaLowerMinutes,
    etaUpperMinutes,
    etaUnavailableReason,
    limitedHistory,
    nextStepInstruction:
      primary?.instructionText ?? "Please check with reception for your next step.",
    updatedAt: context.operationalNow.toISOString(),
  };
}
