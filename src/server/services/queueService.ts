import {
  AssignmentState,
  Prisma,
  ResourceStatus,
  StaffRole,
  StepStatus,
  VisitStatus,
} from "@prisma/client";
import {
  assertDoctorResourceScope,
  type AuthenticatedStaff,
} from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  calculateEtaRange,
  canApplyEarlyFit,
  compareRankedCandidates,
  computeNextDisplacementCredit,
  computeNoShowRetainedCredit,
  pickNext,
  recommendPatientOrder,
  scoreEligibleTask,
  evaluateTaskEligibility,
  getBusyPatientIds,
  type DecisionResult,
  type EtaRangeResult,
  type RankedCandidate,
} from "@/lib/engine";
import { ApiError } from "@/lib/security/http";
import { loadEngineSnapshot } from "@/server/domain-mappers";
import { runLazyReconcile, reconcileInTransaction } from "./reconcileService";

export interface QueueRowView {
  stepId: string;
  visitId: string;
  visitPublicRef: string;
  patientId: string;
  patientPublicCode: string;
  visitType: "APPOINTMENT" | "WALK_IN";
  testTypeCode: string;
  testTypeName: string;
  requiredCategory: "DOCTOR" | "STATION";
  status: StepStatus;
  urgent: boolean;
  urgentReason: string | null;
  eligibleWaitMinutes: number;
  effectiveWaitMinutes: number;
  appointmentAt: string | null;
  checkedInAt: string | null;
  calledAt: string | null;
  noShowHoldExpiresAt: string | null;
  assignedResourceId: string | null;
  assignedResourceCode: string | null;
  assignedResourceName: string | null;
  compatibleResourceIds: string[];
  tier: 0 | 1 | 2 | null;
  agingFlag: boolean;
  isLateAppointment: boolean;
  isEarlyAppointment: boolean;
  scoreTotalMinutes: number | null;
  appointmentBonusMinutes: number;
  retainedCreditMinutes: number;
  displacementCreditMinutes: number;
  eta: EtaRangeResult;
  nextStepInstruction: string | null;
  dependencyPendingCount: number;
  stepVersion: number;
  requeueCount: number;
}

export async function getQueueOverviewForStaff(
  staff: AuthenticatedStaff,
  filters: {
    testTypeCode?: string;
    status?: StepStatus;
    visitType?: "APPOINTMENT" | "WALK_IN";
    resourceId?: string;
    prolongedOnly?: boolean;
    urgentOnly?: boolean;
    limit?: number;
  } = {},
) {
  const db = getDb();
  const { context } = await runLazyReconcile(db);
  const demoRunFilter = context.mode === "DEMO" ? context.activeRunId : undefined;

  if (staff.role === "DOCTOR" && filters.resourceId) {
    assertDoctorResourceScope(staff, filters.resourceId);
  }

  const snapshot = await loadEngineSnapshot(db, context.dayKey, demoRunFilter);
  const nowMs = context.operationalNow.getTime();
  const busyPatientIds = getBusyPatientIds(snapshot.engineTasks);

  const visibleResources =
    staff.role === "DOCTOR" && staff.doctorResourceId
      ? snapshot.engineResources.filter((r) => r.id === staff.doctorResourceId)
      : snapshot.engineResources;

  // Compute recommendations per visible resource (for quick approval & "Why This Patient Next?")
  const recommendations: DecisionResult[] = visibleResources.map((res) =>
    pickNext(res, snapshot.engineTasks, nowMs, snapshot.policy),
  );

  // Build lookup of pre-scored candidates for tasks (best across compatible resources)
  const resById = new Map(snapshot.engineResources.map((r) => [r.id, r]));
  const stepById = new Map(snapshot.engineTasks.map((t) => [t.id, t]));
  const stepsByVisit = new Map<string, typeof snapshot.engineTasks>();
  for (const t of snapshot.engineTasks) {
    const arr = stepsByVisit.get(t.visitId) ?? [];
    arr.push(t);
    stepsByVisit.set(t.visitId, arr);
  }

  // Group eligible startable tasks per category sorted by FlowDesk comparator for ETA list simulation
  const activeCandidatePool = snapshot.engineTasks.filter(
    (t) =>
      (t.status === "READY" || t.status === "WAITING") &&
      (t.visitStatus === "CHECKED_IN" || t.visitStatus === "IN_PROGRESS"),
  );

  const scoredByTaskId = new Map<string, RankedCandidate>();
  for (const t of activeCandidatePool) {
    const dummyCompatibleRes = snapshot.engineResources.find(
      (r) =>
        r.category === t.requiredCategory &&
        r.capabilityTestTypeIds.includes(t.testTypeId),
    );
    if (!dummyCompatibleRes) continue;
    const elig = evaluateTaskEligibility(
      {
        ...dummyCompatibleRes,
        status: "AVAILABLE",
        shiftStartMs: nowMs - 60_000,
        shiftEndMs: nowMs + 60_000,
        activeTaskId: null,
        reservedByCalledTaskId: null,
      },
      t,
      busyPatientIds,
      nowMs,
      snapshot.policy,
    );
    const ranked = scoreEligibleTask(t, elig, nowMs, snapshot.policy);
    scoredByTaskId.set(t.id, ranked);
  }

  const orderedPool = activeCandidatePool
    .map((t) => ({ task: t, ranked: scoredByTaskId.get(t.id) }))
    .filter((x): x is { task: typeof snapshot.engineTasks[number]; ranked: RankedCandidate } =>
      Boolean(x.ranked),
    )
    .sort((a, b) => compareRankedCandidates(a.ranked, b.ranked));

  // Filter rows to non-terminal tasks (or explicitly requested status)
  const targetTasks = snapshot.engineTasks.filter((t) => {
    // Doctor object-level visibility: see only tasks compatible with / assigned to their doctor resource
    if (staff.role === "DOCTOR" && staff.doctorResourceId) {
      const docRes = resById.get(staff.doctorResourceId);
      const isMine = t.assignedResourceId === staff.doctorResourceId;
      const isForMe =
        docRes != null &&
        t.requiredCategory === "DOCTOR" &&
        docRes.capabilityTestTypeIds.includes(t.testTypeId);
      if (!isMine && !isForMe) return false;
    }

    if (filters.status) {
      if (t.status !== filters.status) return false;
    } else if (
      t.status === "COMPLETED" ||
      t.status === "CANCELLED" ||
      t.status === "SKIPPED"
    ) {
      return false;
    }

    if (filters.testTypeCode && t.testTypeCode !== filters.testTypeCode) return false;
    if (filters.visitType && t.visitType !== filters.visitType) return false;
    if (filters.urgentOnly && !t.urgent) return false;

    if (filters.resourceId) {
      const targetRes = resById.get(filters.resourceId);
      const compatible =
        targetRes != null &&
        targetRes.category === t.requiredCategory &&
        targetRes.capabilityTestTypeIds.includes(t.testTypeId);
      if (t.assignedResourceId !== filters.resourceId && !compatible) return false;
    }

    return true;
  });

  // Sort active queue logically: CALLED/IN_PROGRESS first, then ranked READY/WAITING, then BLOCKED/NO_SHOW
  const statusWeight = (s: StepStatus): number => {
    if (s === "IN_PROGRESS") return 0;
    if (s === "CALLED") return 1;
    if (s === "READY" || s === "WAITING") return 2;
    if (s === "BLOCKED") return 3;
    return 4;
  };

  targetTasks.sort((a, b) => {
    const wa = statusWeight(a.status);
    const wb = statusWeight(b.status);
    if (wa !== wb) return wa - wb;
    const ra = scoredByTaskId.get(a.id);
    const rb = scoredByTaskId.get(b.id);
    if (ra && rb) return compareRankedCandidates(ra, rb);
    return a.id.localeCompare(b.id);
  });

  const cappedTasks = targetTasks.slice(0, filters.limit ?? 100);

  const rows: QueueRowView[] = cappedTasks.map((t) => {
    const scored = scoredByTaskId.get(t.id) ?? null;
    const assignedRes = t.assignedResourceId
      ? resById.get(t.assignedResourceId) ?? null
      : null;
    const compatibleIds = snapshot.engineResources
      .filter(
        (r) =>
          r.category === t.requiredCategory &&
          r.capabilityTestTypeIds.includes(t.testTypeId),
      )
      .map((r) => r.id);

    // Build ETA ahead list (only tasks ranked strictly ahead in same category)
    const idxInPool = orderedPool.findIndex((p) => p.task.id === t.id);
    const tasksAhead =
      idxInPool > 0
        ? orderedPool
            .slice(0, idxInPool)
            .filter((p) => p.task.requiredCategory === t.requiredCategory)
            .map((p) => p.task)
        : [];
    const visitTasks = stepsByVisit.get(t.visitId) ?? [t];
    const predTasks = visitTasks.filter((pt) => t.dependencyStepIds.includes(pt.id));

    const eta: EtaRangeResult =
      t.status === "CALLED" || t.status === "IN_PROGRESS"
        ? {
            unavailable: false,
            expectedWaitMinutes: 0,
            bufferMinutes: 0,
            lowerMinutes: 0,
            upperMinutes: 0,
            estimatedStartMs: nowMs,
            estimatedFinishMs: nowMs + t.expectedDurationMinutes * 60_000,
            limitedHistory: false,
            sampleCount: 0,
            displayText: t.status === "CALLED" ? "Called now" : "In progress",
          }
        : calculateEtaRange(
            t,
            tasksAhead,
            snapshot.engineResources,
            snapshot.durationStats,
            nowMs,
            snapshot.policy,
            { predecessorTasks: predTasks },
          );

    const routing =
      visitTasks.length > 1
        ? recommendPatientOrder(
            visitTasks,
            snapshot.engineResources,
            nowMs,
            snapshot.policy,
            snapshot.durationStats,
          )
        : [];
    const nextStepInstruction = routing[0]?.instructionText ?? null;

    const depPendingCount = t.dependencyStepIds.filter(
      (id) => !t.completedDependencyStepIds.includes(id),
    ).length;

    const eligibleWait =
      scored?.score.baseEligibleWaitMinutes ??
      (t.eligibleSinceMs != null ? Math.max(0, (nowMs - t.eligibleSinceMs) / 60_000) : 0);
    const effectiveWait =
      scored?.score.effectiveWaitMinutes ??
      eligibleWait + t.retainedCreditMinutes + t.displacementCreditMinutes;

    const stepRecord = stepById.get(t.id);
    const rawStep = snapshot.rawSteps.find((s) => s.id === t.id);

    return {
      stepId: t.id,
      visitId: t.visitId,
      visitPublicRef: t.visitPublicRef,
      patientId: t.patientId,
      patientPublicCode: t.patientPublicCode,
      visitType: t.visitType,
      testTypeCode: t.testTypeCode,
      testTypeName: t.testTypeName,
      requiredCategory: t.requiredCategory,
      status: t.status,
      urgent: t.urgent,
      urgentReason: t.urgentReason ?? null,
      eligibleWaitMinutes: Math.round(eligibleWait * 10) / 10,
      effectiveWaitMinutes: Math.round(effectiveWait * 10) / 10,
      appointmentAt: t.appointmentAtMs ? new Date(t.appointmentAtMs).toISOString() : null,
      checkedInAt: t.checkedInAtMs ? new Date(t.checkedInAtMs).toISOString() : null,
      calledAt: t.calledAtMs ? new Date(t.calledAtMs).toISOString() : null,
      noShowHoldExpiresAt: t.noShowHoldExpiresAtMs
        ? new Date(t.noShowHoldExpiresAtMs).toISOString()
        : null,
      assignedResourceId: t.assignedResourceId ?? null,
      assignedResourceCode: assignedRes?.code ?? null,
      assignedResourceName: assignedRes?.name ?? null,
      compatibleResourceIds: compatibleIds,
      tier: scored?.tier ?? null,
      agingFlag: scored?.score.agingFlag ?? false,
      isLateAppointment: scored?.score.isLateAppointment ?? false,
      isEarlyAppointment: scored?.score.isEarlyAppointment ?? false,
      scoreTotalMinutes: scored?.score.totalScoreMinutes ?? null,
      appointmentBonusMinutes: scored?.score.appointmentBonusMinutes ?? 0,
      retainedCreditMinutes: t.retainedCreditMinutes,
      displacementCreditMinutes: t.displacementCreditMinutes,
      eta,
      nextStepInstruction,
      dependencyPendingCount: depPendingCount,
      stepVersion: rawStep?.version ?? 1,
      requeueCount: stepRecord?.requeueCount ?? 0,
    };
  });

  const filteredRows = filters.prolongedOnly
    ? rows.filter((r) => r.effectiveWaitMinutes >= snapshot.policy.walkInAgingFlagMinutes)
    : rows;

  return {
    clock: {
      mode: context.mode,
      dayKey: context.dayKey,
      operationalNow: context.operationalNow.toISOString(),
      snapshotName: context.snapshotName,
      activeRunId: context.activeRunId,
    },
    policyVersion: snapshot.policy.policyVersion,
    resources: visibleResources.map((r) => {
      const raw = snapshot.rawResources.find((rr) => rr.id === r.id);
      return {
        ...r,
        version: raw?.version ?? 1,
      };
    }),
    recommendations,
    rows: filteredRows,
    totalMatching: filters.prolongedOnly ? filteredRows.length : targetTasks.length,
  };
}

export async function getRecommendationForResource(
  resourceId: string,
  staff: AuthenticatedStaff,
) {
  assertDoctorResourceScope(staff, resourceId);
  const db = getDb();
  const { context } = await runLazyReconcile(db);
  const snapshot = await loadEngineSnapshot(
    db,
    context.dayKey,
    context.mode === "DEMO" ? context.activeRunId : undefined,
  );
  const resource = snapshot.engineResources.find((r) => r.id === resourceId);
  if (!resource) {
    throw new ApiError(404, "RESOURCE_NOT_FOUND", "Resource not found.");
  }
  const decision = pickNext(
    resource,
    snapshot.engineTasks,
    context.operationalNow.getTime(),
    snapshot.policy,
  );
  const rawRes = snapshot.rawResources.find((r) => r.id === resourceId);
  const selectedStep = decision.selected
    ? snapshot.rawSteps.find((s) => s.id === decision.selected?.taskId)
    : null;

  return {
    decision,
    expectedResourceVersion: rawRes?.version ?? 1,
    expectedStepVersion: selectedStep?.version ?? null,
    operationalNow: context.operationalNow.toISOString(),
  };
}

/**
 * Transactional approval with optimistic concurrency (`WHERE id = ? AND version = ?`)
 * and DecisionSnapshot persistence inside append-only EventLog (PRD 3.7 & 6.9).
 */
export async function approveAndCallNext(
  input: {
    resourceId: string;
    visitStepId: string;
    expectedStepVersion: number;
    expectedResourceVersion: number;
    overrideReason?: string;
  },
  actor: AuthenticatedStaff,
) {
  assertDoctorResourceScope(actor, input.resourceId);
  const db = getDb();
  const { context } = await runLazyReconcile(db);

  try {
    return await db.$transaction(async (tx) => {
      await reconcileInTransaction(tx, context);

      const snapshot = await loadEngineSnapshot(
        tx,
        context.dayKey,
        context.mode === "DEMO" ? context.activeRunId : undefined,
      );
      const resource = snapshot.engineResources.find((r) => r.id === input.resourceId);
      const task = snapshot.engineTasks.find((t) => t.id === input.visitStepId);
      if (!resource || !task) {
        throw new ApiError(404, "NOT_FOUND", "Resource or service step not found.");
      }

      const nowMs = context.operationalNow.getTime();
      const decision = pickNext(resource, snapshot.engineTasks, nowMs, snapshot.policy);
      const isOverride = decision.selected?.taskId !== input.visitStepId;

      if (isOverride) {
        if (actor.role !== StaffRole.MANAGER) {
          throw new ApiError(
            403,
            "OVERRIDE_FORBIDDEN",
            "Only Managers may override the engine recommendation.",
          );
        }
        if (!input.overrideReason || input.overrideReason.trim().length < 3) {
          throw new ApiError(
            400,
            "OVERRIDE_REASON_REQUIRED",
            "An override reason is required when selecting a different candidate.",
          );
        }
      }

      // Confirm requested task is still hard-eligible for this resource!
      const candidateInRank = decision.rankedCandidates.find(
        (c) => c.taskId === input.visitStepId,
      );
      if (!candidateInRank) {
        throw new ApiError(
          409,
          "TASK_NOT_ELIGIBLE",
          "The selected task is no longer eligible for this resource. Refresh the queue.",
        );
      }

      // Optimistic concurrency update on VisitStep
      const holdExpiresAt = new Date(
        nowMs + snapshot.policy.noShowHoldMinutes * 60_000,
      );
      const stepUpdated = await tx.visitStep.updateMany({
        where: {
          id: input.visitStepId,
          version: input.expectedStepVersion,
          status: { in: [StepStatus.READY, StepStatus.WAITING] },
        },
        data: {
          status: StepStatus.CALLED,
          assignedResourceId: input.resourceId,
          calledAt: context.operationalNow,
          noShowHoldExpiresAt: holdExpiresAt,
          version: { increment: 1 },
        },
      });
      if (stepUpdated.count === 0) {
        throw new ApiError(
          409,
          "CONFLICT_STALE_STEP",
          "Queue state changed before approval (stale task version). Please refresh.",
        );
      }

      // Optimistic concurrency update on Resource
      const resUpdated = await tx.resource.updateMany({
        where: {
          id: input.resourceId,
          version: input.expectedResourceVersion,
          status: ResourceStatus.AVAILABLE,
        },
        data: {
          status: ResourceStatus.BUSY,
          version: { increment: 1 },
        },
      });
      if (resUpdated.count === 0) {
        throw new ApiError(
          409,
          "CONFLICT_STALE_RESOURCE",
          "Resource state changed before approval (stale resource version). Please refresh.",
        );
      }

      // Create reserved ResourceAssignment (backed by DB partial unique indexes!)
      const assignment = await tx.resourceAssignment.create({
        data: {
          visitStepId: input.visitStepId,
          resourceId: input.resourceId,
          patientId: task.patientId,
          state: AssignmentState.RESERVED,
          assignedAt: context.operationalNow,
          approvedById: actor.id,
          overrideReason: isOverride ? input.overrideReason ?? null : null,
          simulationRunId: context.mode === "DEMO" ? context.activeRunId : null,
        },
      });

      // Persist DecisionSnapshot (top 5 candidates + policy hash + explanation)
      const decisionSnapshot = {
        policyVersion: decision.policyVersion,
        policyHash: decision.policyHash,
        resourceCode: decision.resourceCode,
        recommendedTaskId: decision.selected?.taskId ?? null,
        approvedTaskId: input.visitStepId,
        isOverride,
        overrideReason: isOverride ? input.overrideReason ?? null : null,
        headline: decision.explanation.headline,
        top5Candidates: decision.rankedCandidates.slice(0, 5).map((c) => ({
          taskId: c.taskId,
          patientPublicCode: c.patientPublicCode,
          visitPublicRef: c.visitPublicRef,
          testTypeCode: c.testTypeCode,
          tier: c.tier,
          effectiveWaitMinutes: c.score.effectiveWaitMinutes,
          appointmentBonusMinutes: c.score.appointmentBonusMinutes,
          totalScoreMinutes: c.score.totalScoreMinutes,
          reasonCodes: c.reasonCodes,
        })),
      };

      await tx.eventLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          entityType: "VisitStep",
          entityId: input.visitStepId,
          eventType: isOverride ? "RECOMMENDATION_OVERRIDDEN_AND_CALLED" : "CALL_NEXT_APPROVED",
          reason: isOverride
            ? input.overrideReason ?? "Manager override"
            : decision.explanation.summary,
          metadata: decisionSnapshot as Prisma.InputJsonValue,
          occurredAt: context.operationalNow,
          simulationRunId: context.activeRunId,
        },
      });

      return {
        assignment,
        decisionSnapshot,
        holdExpiresAt: holdExpiresAt.toISOString(),
      };
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      throw new ApiError(
        409,
        "CONFLICT_ACTIVE_ASSIGNMENT",
        "Concurrent assignment conflict detected (resource, step, or patient already active).",
      );
    }
    throw err;
  }
}

export async function startStep(
  stepId: string,
  expectedVersion: number,
  actor: AuthenticatedStaff,
) {
  const db = getDb();
  const { context } = await runLazyReconcile(db);

  return db.$transaction(async (tx) => {
    const existing = await tx.visitStep.findUnique({ where: { id: stepId } });
    if (!existing) throw new ApiError(404, "STEP_NOT_FOUND", "Service step not found.");
    if (existing.assignedResourceId) {
      assertDoctorResourceScope(actor, existing.assignedResourceId);
    }
    if (existing.status !== StepStatus.CALLED) {
      throw new ApiError(
        409,
        "INVALID_TRANSITION",
        `Step must be CALLED before starting (current status: ${existing.status}).`,
      );
    }

    const updated = await tx.visitStep.updateMany({
      where: { id: stepId, version: expectedVersion, status: StepStatus.CALLED },
      data: {
        status: StepStatus.IN_PROGRESS,
        startedAt: context.operationalNow,
        version: { increment: 1 },
      },
    });
    if (updated.count === 0) {
      throw new ApiError(409, "CONFLICT_STALE_STEP", "Step changed concurrently; refresh.");
    }

    await tx.resourceAssignment.updateMany({
      where: { visitStepId: stepId, state: AssignmentState.RESERVED },
      data: {
        state: AssignmentState.ACTIVE,
        startedAt: context.operationalNow,
        version: { increment: 1 },
      },
    });

    await tx.visit.update({
      where: { id: existing.visitId },
      data: { status: VisitStatus.IN_PROGRESS },
    });

    await tx.eventLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        entityType: "VisitStep",
        entityId: stepId,
        eventType: "STEP_STARTED",
        reason: "Patient arrived and service started",
        occurredAt: context.operationalNow,
        simulationRunId: context.activeRunId,
      },
    });

    return tx.visitStep.findUnique({ where: { id: stepId } });
  });
}

export async function completeStep(
  stepId: string,
  expectedVersion: number,
  actor: AuthenticatedStaff,
) {
  const db = getDb();
  const { context } = await runLazyReconcile(db);

  return db.$transaction(async (tx) => {
    const existing = await tx.visitStep.findUnique({
      where: { id: stepId },
      include: { visit: { include: { steps: true } } },
    });
    if (!existing) throw new ApiError(404, "STEP_NOT_FOUND", "Service step not found.");
    if (existing.assignedResourceId) {
      assertDoctorResourceScope(actor, existing.assignedResourceId);
    }
    if (existing.status !== StepStatus.IN_PROGRESS) {
      throw new ApiError(
        409,
        "INVALID_TRANSITION",
        `Step must be IN_PROGRESS before completing (current: ${existing.status}).`,
      );
    }

    const actualDurationMinutes = existing.startedAt
      ? Math.max(
          1,
          Math.round(
            (context.operationalNow.getTime() - existing.startedAt.getTime()) / 60_000,
          ),
        )
      : null;

    const updated = await tx.visitStep.updateMany({
      where: { id: stepId, version: expectedVersion, status: StepStatus.IN_PROGRESS },
      data: {
        status: StepStatus.COMPLETED,
        completedAt: context.operationalNow,
        actualDurationMinutes,
        version: { increment: 1 },
      },
    });
    if (updated.count === 0) {
      throw new ApiError(409, "CONFLICT_STALE_STEP", "Step changed concurrently; refresh.");
    }

    await tx.resourceAssignment.updateMany({
      where: { visitStepId: stepId, state: AssignmentState.ACTIVE },
      data: {
        state: AssignmentState.COMPLETED,
        releasedAt: context.operationalNow,
        version: { increment: 1 },
      },
    });

    if (existing.assignedResourceId) {
      const res = await tx.resource.findUnique({
        where: { id: existing.assignedResourceId },
      });
      if (res && res.status === ResourceStatus.BUSY) {
        await tx.resource.update({
          where: { id: res.id },
          data: {
            status: ResourceStatus.AVAILABLE,
            version: { increment: 1 },
          },
        });
      }
    }

    // Unlock any dependent steps whose prerequisites are now complete.
    await reconcileInTransaction(tx, context);

    // Check if the entire visit is now complete.
    const remainingOpen = await tx.visitStep.count({
      where: {
        visitId: existing.visitId,
        status: {
          notIn: [StepStatus.COMPLETED, StepStatus.CANCELLED, StepStatus.SKIPPED],
        },
      },
    });
    if (remainingOpen === 0) {
      await tx.visit.update({
        where: { id: existing.visitId },
        data: { status: VisitStatus.COMPLETED },
      });
    }

    await tx.eventLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        entityType: "VisitStep",
        entityId: stepId,
        eventType: "STEP_COMPLETED",
        reason: "Service completed",
        metadata: {
          actualDurationMinutes,
          releasedResourceId: existing.assignedResourceId,
        },
        occurredAt: context.operationalNow,
        simulationRunId: context.activeRunId,
      },
    });

    return tx.visitStep.findUnique({ where: { id: stepId } });
  });
}

export async function markStepNoShow(
  stepId: string,
  expectedVersion: number,
  actor: AuthenticatedStaff,
  reason?: string,
) {
  const db = getDb();
  const { context } = await runLazyReconcile(db);

  return db.$transaction(async (tx) => {
    const existing = await tx.visitStep.findUnique({ where: { id: stepId } });
    if (!existing) throw new ApiError(404, "STEP_NOT_FOUND", "Service step not found.");
    if (existing.status !== StepStatus.CALLED || !existing.calledAt) {
      throw new ApiError(
        409,
        "INVALID_TRANSITION",
        "Only a CALLED step can be marked NO_SHOW.",
      );
    }

    const { policy } = await loadEngineSnapshot(tx, context.dayKey);
    const holdExpiresAt =
      existing.noShowHoldExpiresAt ??
      new Date(existing.calledAt.getTime() + policy.noShowHoldMinutes * 60_000);

    if (context.operationalNow.getTime() < holdExpiresAt.getTime()) {
      throw new ApiError(
        409,
        "NO_SHOW_HOLD_ACTIVE",
        `Cannot mark no-show before the ${policy.noShowHoldMinutes}-minute operational response hold expires.`,
      );
    }

    const updated = await tx.visitStep.updateMany({
      where: { id: stepId, version: expectedVersion, status: StepStatus.CALLED },
      data: {
        status: StepStatus.NO_SHOW,
        assignedResourceId: null,
        version: { increment: 1 },
      },
    });
    if (updated.count === 0) {
      throw new ApiError(409, "CONFLICT_STALE_STEP", "Step changed concurrently; refresh.");
    }

    await tx.resourceAssignment.updateMany({
      where: { visitStepId: stepId, state: AssignmentState.RESERVED },
      data: {
        state: AssignmentState.NO_SHOW_EXPIRED,
        releasedAt: context.operationalNow,
        version: { increment: 1 },
      },
    });

    if (existing.assignedResourceId) {
      await tx.resource.updateMany({
        where: { id: existing.assignedResourceId, status: ResourceStatus.BUSY },
        data: { status: ResourceStatus.AVAILABLE, version: { increment: 1 } },
      });
    }

    await tx.eventLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        entityType: "VisitStep",
        entityId: stepId,
        eventType: "NO_SHOW_RECORDED",
        reason: reason ?? "Patient did not respond within hold window",
        occurredAt: context.operationalNow,
        simulationRunId: context.activeRunId,
      },
    });

    return tx.visitStep.findUnique({ where: { id: stepId } });
  });
}

export async function requeueNoShowStep(
  stepId: string,
  expectedVersion: number,
  actor: AuthenticatedStaff,
  reason?: string,
) {
  const db = getDb();
  const { context } = await runLazyReconcile(db);

  return db.$transaction(async (tx) => {
    const existing = await tx.visitStep.findUnique({ where: { id: stepId } });
    if (!existing) throw new ApiError(404, "STEP_NOT_FOUND", "Service step not found.");
    if (existing.status !== StepStatus.NO_SHOW) {
      throw new ApiError(
        409,
        "INVALID_TRANSITION",
        "Only a NO_SHOW step can be requeued.",
      );
    }

    const { policy } = await loadEngineSnapshot(tx, context.dayKey);
    const priorWaitMinutes =
      existing.eligibleSince && existing.calledAt
        ? Math.max(
            0,
            (existing.calledAt.getTime() - existing.eligibleSince.getTime()) / 60_000,
          )
        : 0;
    const retainedCredit = computeNoShowRetainedCredit(priorWaitMinutes, policy);

    const updated = await tx.visitStep.updateMany({
      where: { id: stepId, version: expectedVersion, status: StepStatus.NO_SHOW },
      data: {
        status: StepStatus.READY,
        lastRequeuedAt: context.operationalNow,
        retainedCreditMinutes: retainedCredit,
        requeueCount: { increment: 1 },
        version: { increment: 1 },
      },
    });
    if (updated.count === 0) {
      throw new ApiError(409, "CONFLICT_STALE_STEP", "Step changed concurrently; refresh.");
    }

    await tx.eventLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        entityType: "VisitStep",
        entityId: stepId,
        eventType: "NO_SHOW_REQUEUED",
        reason: reason ?? "Returning patient requeued with capped retained credit",
        metadata: {
          priorWaitMinutes: Math.round(priorWaitMinutes * 10) / 10,
          retainedCreditMinutes: retainedCredit,
          capMinutes: policy.noShowRetainedCreditCapMinutes,
        },
        occurredAt: context.operationalNow,
        simulationRunId: context.activeRunId,
      },
    });

    return tx.visitStep.findUnique({ where: { id: stepId } });
  });
}

/**
 * Sets or removes urgency (PRD 4.4 & 6.4).
 * Caller MUST pass `requireUrgencyPermission()` before calling this service.
 */
export async function setStepUrgency(
  stepId: string,
  input: { urgent: boolean; reason: string; expectedVersion?: number },
  actor: AuthenticatedStaff,
) {
  // Double-check permission at service layer too (defense in depth!)
  if (
    !actor.active ||
    (actor.role !== StaffRole.DOCTOR && actor.role !== StaffRole.MANAGER) ||
    !actor.canAssignUrgency
  ) {
    throw new ApiError(
      403,
      "URGENCY_FORBIDDEN",
      "Only active DOCTOR or MANAGER accounts with canAssignUrgency=true may modify urgency.",
    );
  }

  const db = getDb();
  const { context } = await runLazyReconcile(db);

  return db.$transaction(async (tx) => {
    const snapshot = await loadEngineSnapshot(
      tx,
      context.dayKey,
      context.mode === "DEMO" ? context.activeRunId : undefined,
    );
    const existing = await tx.visitStep.findUnique({ where: { id: stepId } });
    if (!existing) throw new ApiError(404, "STEP_NOT_FOUND", "Service step not found.");

    if (
      existing.status === StepStatus.COMPLETED ||
      existing.status === StepStatus.CANCELLED
    ) {
      throw new ApiError(
        409,
        "INVALID_TRANSITION",
        "Cannot alter urgency on a completed or cancelled step.",
      );
    }

    const whereClause: Prisma.VisitStepWhereInput = { id: stepId };
    if (input.expectedVersion !== undefined) {
      whereClause.version = input.expectedVersion;
    }

    const updated = await tx.visitStep.updateMany({
      where: whereClause,
      data: {
        urgent: input.urgent,
        urgentById: input.urgent ? actor.id : null,
        urgentReason: input.urgent ? input.reason : null,
        urgentAt: input.urgent ? context.operationalNow : null,
        version: { increment: 1 },
      },
    });
    if (updated.count === 0) {
      throw new ApiError(409, "CONFLICT_STALE_STEP", "Step changed concurrently; refresh.");
    }

    // Apply capped fairness displacement credit to waiting non-urgent compatible tasks
    // that are actually displaced by this urgent insertion.
    const displacedIds: string[] = [];
    if (input.urgent && !existing.urgent) {
      const targetTask = snapshot.engineTasks.find((t) => t.id === stepId);
      if (targetTask) {
        const compatibleWaiting = snapshot.engineTasks.filter(
          (t) =>
            t.id !== stepId &&
            !t.urgent &&
            (t.status === "READY" || t.status === "WAITING") &&
            t.requiredCategory === targetTask.requiredCategory &&
            t.testTypeId === targetTask.testTypeId &&
            (t.eligibleSinceMs ?? Number.POSITIVE_INFINITY) <=
              (targetTask.eligibleSinceMs ?? context.operationalNow.getTime()),
        );
        for (const displaced of compatibleWaiting) {
          const nextCredit = computeNextDisplacementCredit(
            displaced.displacementCreditMinutes,
            snapshot.policy,
          );
          await tx.visitStep.update({
            where: { id: displaced.id },
            data: {
              displacementCount: { increment: 1 },
              displacementCreditMinutes: nextCredit,
            },
          });
          displacedIds.push(displaced.id);
        }
      }
    }

    await tx.eventLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        entityType: "VisitStep",
        entityId: stepId,
        eventType: input.urgent ? "URGENCY_ASSIGNED" : "URGENCY_REMOVED",
        reason: input.reason,
        metadata: {
          oldUrgent: existing.urgent,
          newUrgent: input.urgent,
          displacedTaskIds: displacedIds,
        },
        occurredAt: context.operationalNow,
        simulationRunId: context.activeRunId,
      },
    });

    return tx.visitStep.findUnique({ where: { id: stepId } });
  });
}

export async function approveEarlyFit(
  stepId: string,
  input: {
    resourceId: string;
    expectedStepVersion: number;
    expectedResourceVersion: number;
    reason: string;
  },
  actor: AuthenticatedStaff,
) {
  const db = getDb();
  const { context } = await runLazyReconcile(db);

  return db.$transaction(async (tx) => {
    const snapshot = await loadEngineSnapshot(
      tx,
      context.dayKey,
      context.mode === "DEMO" ? context.activeRunId : undefined,
    );
    const res = snapshot.engineResources.find((r) => r.id === input.resourceId);
    const task = snapshot.engineTasks.find((t) => t.id === stepId);
    if (!res || !task) {
      throw new ApiError(404, "NOT_FOUND", "Resource or service step not found.");
    }

    const check = canApplyEarlyFit(
      res,
      task,
      snapshot.engineTasks,
      context.operationalNow.getTime(),
      snapshot.policy,
    );
    if (!check.allowed) {
      throw new ApiError(409, "EARLY_FIT_REJECTED", check.reason);
    }

    const stepUpdated = await tx.visitStep.updateMany({
      where: {
        id: stepId,
        version: input.expectedStepVersion,
        status: { in: [StepStatus.READY, StepStatus.WAITING] },
      },
      data: {
        earlyFitApproved: true,
        status: StepStatus.CALLED,
        assignedResourceId: input.resourceId,
        calledAt: context.operationalNow,
        noShowHoldExpiresAt: new Date(
          context.operationalNow.getTime() + snapshot.policy.noShowHoldMinutes * 60_000,
        ),
        version: { increment: 1 },
      },
    });
    if (stepUpdated.count === 0) {
      throw new ApiError(409, "CONFLICT_STALE_STEP", "Step changed concurrently; refresh.");
    }

    const resUpdated = await tx.resource.updateMany({
      where: {
        id: input.resourceId,
        version: input.expectedResourceVersion,
        status: ResourceStatus.AVAILABLE,
      },
      data: { status: ResourceStatus.BUSY, version: { increment: 1 } },
    });
    if (resUpdated.count === 0) {
      throw new ApiError(409, "CONFLICT_STALE_RESOURCE", "Resource changed concurrently.");
    }

    await tx.resourceAssignment.create({
      data: {
        visitStepId: stepId,
        resourceId: input.resourceId,
        patientId: task.patientId,
        state: AssignmentState.RESERVED,
        assignedAt: context.operationalNow,
        approvedById: actor.id,
        overrideReason: input.reason,
        simulationRunId: context.mode === "DEMO" ? context.activeRunId : null,
      },
    });

    await tx.eventLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        entityType: "VisitStep",
        entityId: stepId,
        eventType: "EARLY_FIT_APPROVED",
        reason: input.reason,
        metadata: { resourceId: input.resourceId },
        occurredAt: context.operationalNow,
        simulationRunId: context.activeRunId,
      },
    });

    return tx.visitStep.findUnique({ where: { id: stepId } });
  });
}

/**
 * Audited Manager action to grant/revoke `canAssignUrgency` for ANOTHER eligible DOCTOR/MANAGER user.
 * Cannot self-grant/revoke; cannot grant to a RECEPTIONIST (PRD 4.4).
 */
export async function updateStaffUrgencyPermission(
  targetStaffId: string,
  input: { canAssignUrgency: boolean; reason: string },
  actor: AuthenticatedStaff,
) {
  if (actor.role !== StaffRole.MANAGER) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Only Managers may change staff urgency permissions.",
    );
  }
  if (actor.id === targetStaffId) {
    throw new ApiError(
      403,
      "SELF_GRANT_FORBIDDEN",
      "A user cannot grant or revoke their own clinical urgency permission.",
    );
  }

  const db = getDb();
  const { context } = await runLazyReconcile(db);

  return db.$transaction(async (tx) => {
    const target = await tx.staffUser.findUnique({ where: { id: targetStaffId } });
    if (!target) {
      throw new ApiError(404, "STAFF_NOT_FOUND", "Target staff user not found.");
    }
    if (target.role !== StaffRole.DOCTOR && target.role !== StaffRole.MANAGER) {
      throw new ApiError(
        400,
        "INELIGIBLE_ROLE",
        "Receptionists cannot hold clinical urgency assignment permission.",
      );
    }

    const updated = await tx.staffUser.update({
      where: { id: targetStaffId },
      data: { canAssignUrgency: input.canAssignUrgency },
      select: {
        id: true,
        displayName: true,
        role: true,
        canAssignUrgency: true,
      },
    });

    await tx.eventLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        entityType: "StaffUser",
        entityId: targetStaffId,
        eventType: "URGENCY_PERMISSION_CHANGED",
        reason: input.reason,
        metadata: {
          targetUserId: targetStaffId,
          targetRole: target.role,
          oldValue: target.canAssignUrgency,
          newValue: input.canAssignUrgency,
        },
        occurredAt: context.operationalNow,
        simulationRunId: context.activeRunId,
      },
    });

    return updated;
  });
}
