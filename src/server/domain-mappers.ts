import type {
  Resource,
  ResourceCapability,
  StepDependency,
  TestType,
  Visit,
  VisitStep,
} from "@prisma/client";
import { makeIstInstant } from "@/lib/clock";
import {
  DEFAULT_SCHEDULING_POLICY,
  mergePolicyOverrides,
  schedulingPolicySchema,
  type DurationStatsMap,
  type EngineResource,
  type EngineTask,
  type SchedulingPolicy,
} from "@/lib/engine";
import type { DbClient, DbTransactionClient } from "@/lib/db";

export type ResourceWithRelations = Resource & {
  capabilities: ResourceCapability[];
};

export type StepWithRelations = VisitStep & {
  visit: Visit & { patient: { id: string; publicCode: string } };
  testType: TestType;
  dependencies: StepDependency[];
};

export function mapResourceToEngine(
  resource: ResourceWithRelations,
  dayKey: string,
  activeStepByResourceId: ReadonlyMap<string, VisitStep>,
  calledStepByResourceId: ReadonlyMap<string, VisitStep>,
): EngineResource {
  const shiftStartMs = makeIstInstant(
    dayKey,
    Math.floor(resource.shiftStartMinute / 60),
    resource.shiftStartMinute % 60,
  ).getTime();
  const shiftEndMs = makeIstInstant(
    dayKey,
    Math.floor(resource.shiftEndMinute / 60),
    resource.shiftEndMinute % 60,
  ).getTime();
  const breakStartMs =
    resource.breakStartMinute != null
      ? makeIstInstant(
          dayKey,
          Math.floor(resource.breakStartMinute / 60),
          resource.breakStartMinute % 60,
        ).getTime()
      : null;
  const breakEndMs =
    resource.breakEndMinute != null
      ? makeIstInstant(
          dayKey,
          Math.floor(resource.breakEndMinute / 60),
          resource.breakEndMinute % 60,
        ).getTime()
      : null;

  const activeStep = activeStepByResourceId.get(resource.id) ?? null;
  const calledStep = calledStepByResourceId.get(resource.id) ?? null;

  return {
    id: resource.id,
    code: resource.code,
    name: resource.name,
    category: resource.category,
    roomLabel: resource.roomLabel,
    capabilityTestTypeIds: resource.capabilities.map((c) => c.testTypeId),
    status: resource.status,
    shiftStartMs,
    shiftEndMs,
    breakStartMs,
    breakEndMs,
    unavailableUntilMs: resource.unavailableUntil?.getTime() ?? null,
    unavailableReason: resource.unavailableReason,
    activeTaskId: activeStep?.id ?? null,
    activeTaskTestTypeId: activeStep?.testTypeId ?? null,
    activeTaskStartedAtMs: activeStep?.startedAt?.getTime() ?? null,
    reservedByCalledTaskId: calledStep?.id ?? null,
    version: resource.version,
  };
}

export function mapStepToEngineTask(
  step: StepWithRelations,
  completedStepIds: ReadonlySet<string>,
): EngineTask {
  const depIds = step.dependencies.map((d) => d.dependsOnStepId);
  const completedDeps = depIds.filter((id) => completedStepIds.has(id));

  return {
    id: step.id,
    visitId: step.visitId,
    patientId: step.visit.patientId,
    patientPublicCode: step.visit.patient.publicCode,
    visitPublicRef: step.visit.publicRef,
    visitType: step.visit.type,
    visitStatus: step.visit.status,
    patientPresent:
      step.visit.checkedInAt !== null &&
      (step.visit.status === "CHECKED_IN" || step.visit.status === "IN_PROGRESS"),
    testTypeId: step.testTypeId,
    testTypeCode: step.testType.code,
    testTypeName: step.testType.name,
    requiredCategory: step.testType.resourceCategory,
    expectedDurationMinutes: step.testType.expectedDurationMinutes,
    status: step.status,
    urgent: step.urgent,
    urgentReason: step.urgentReason,
    urgentAtMs: step.urgentAt?.getTime() ?? null,
    appointmentAtMs: step.visit.appointmentAt?.getTime() ?? null,
    arrivedAtMs: step.visit.arrivedAt?.getTime() ?? null,
    checkedInAtMs: step.visit.checkedInAt?.getTime() ?? null,
    convertedToWalkInAtMs: step.visit.convertedToWalkInAt?.getTime() ?? null,
    eligibleSinceMs: step.eligibleSince?.getTime() ?? null,
    calledAtMs: step.calledAt?.getTime() ?? null,
    noShowHoldExpiresAtMs: step.noShowHoldExpiresAt?.getTime() ?? null,
    startedAtMs: step.startedAt?.getTime() ?? null,
    completedAtMs: step.completedAt?.getTime() ?? null,
    assignedResourceId: step.assignedResourceId,
    retainedCreditMinutes: step.retainedCreditMinutes,
    displacementCreditMinutes: step.displacementCreditMinutes,
    requeueCount: step.requeueCount,
    lastRequeuedAtMs: step.lastRequeuedAt?.getTime() ?? null,
    earlyFitApproved: step.earlyFitApproved,
    dependencyStepIds: depIds,
    completedDependencyStepIds: completedDeps,
  };
}

export async function loadActivePolicy(
  db: DbClient | DbTransactionClient,
): Promise<SchedulingPolicy> {
  const row = await db.policyConfig.findUnique({ where: { key: "active" } });
  if (!row || !row.values || typeof row.values !== "object") {
    return DEFAULT_SCHEDULING_POLICY;
  }
  const parsed = schedulingPolicySchema.safeParse(row.values);
  if (parsed.success) return parsed.data;
  return mergePolicyOverrides(undefined);
}

/**
 * Loads up to `rollingDurationWindow` most recent completed durations per test type
 * from PostgreSQL so ETA estimates reflect observed service times (PRD 6.8 & 8.3).
 */
export async function loadDurationStats(
  db: DbClient | DbTransactionClient,
  policy: SchedulingPolicy,
  simulationRunId?: string | null,
): Promise<DurationStatsMap> {
  const testTypes = await db.testType.findMany({ select: { id: true } });
  const map: Record<string, number[]> = {};

  for (const tt of testTypes) {
    const recent = await db.visitStep.findMany({
      where: {
        testTypeId: tt.id,
        status: "COMPLETED",
        actualDurationMinutes: { not: null },
        ...(simulationRunId !== undefined ? { simulationRunId } : {}),
      },
      orderBy: { completedAt: "desc" },
      take: policy.rollingDurationWindow,
      select: { actualDurationMinutes: true },
    });
    // Reverse so oldest->newest matches slice(-window)
    map[tt.id] = recent
      .map((r) => r.actualDurationMinutes)
      .filter((v): v is number => v !== null && v > 0)
      .reverse();
  }

  return map;
}

export async function loadEngineSnapshot(
  db: DbClient | DbTransactionClient,
  dayKey: string,
  demoRunFilter?: string | null,
): Promise<{
  policy: SchedulingPolicy;
  engineResources: EngineResource[];
  engineTasks: EngineTask[];
  rawResources: ResourceWithRelations[];
  rawSteps: StepWithRelations[];
  durationStats: DurationStatsMap;
}> {
  const policy = await loadActivePolicy(db);
  const rawResources = await db.resource.findMany({
    include: { capabilities: true },
    orderBy: { code: "asc" },
  });

  const rawSteps = await db.visitStep.findMany({
    where: {
      visit: {
        visitDay: dayKey,
        ...(demoRunFilter ? { simulationRunId: demoRunFilter } : {}),
      },
    },
    include: {
      visit: {
        include: {
          patient: {
            select: { id: true, publicCode: true },
          },
        },
      },
      testType: true,
      dependencies: true,
    },
    orderBy: { id: "asc" },
  });

  const activeByRes = new Map<string, VisitStep>();
  const calledByRes = new Map<string, VisitStep>();
  const completedIds = new Set<string>();

  for (const step of rawSteps) {
    if (step.status === "COMPLETED") {
      completedIds.add(step.id);
    }
    if (step.status === "IN_PROGRESS" && step.assignedResourceId) {
      activeByRes.set(step.assignedResourceId, step);
    } else if (step.status === "CALLED" && step.assignedResourceId) {
      calledByRes.set(step.assignedResourceId, step);
    }
  }

  const engineResources = rawResources.map((r) =>
    mapResourceToEngine(r, dayKey, activeByRes, calledByRes),
  );
  const engineTasks = rawSteps.map((s) => mapStepToEngineTask(s, completedIds));
  const durationStats = await loadDurationStats(db, policy, demoRunFilter);

  return {
    policy,
    engineResources,
    engineTasks,
    rawResources,
    rawSteps,
    durationStats,
  };
}
