import type { SchedulingPolicy } from "./policy";
import type {
  EligibilityCheckResult,
  EngineResource,
  EngineStepStatus,
  EngineTask,
  IneligibilityReason,
} from "./types";

const MS_PER_MINUTE = 60_000;

const STARTABLE_STATUSES: ReadonlySet<EngineStepStatus> = new Set([
  "WAITING",
  "READY",
]);

const ACTIVE_PATIENT_STATUSES: ReadonlySet<EngineStepStatus> = new Set([
  "CALLED",
  "IN_PROGRESS",
]);

export function checkResourceAvailability(
  resource: EngineResource,
  nowMs: number,
): IneligibilityReason[] {
  const reasons: IneligibilityReason[] = [];

  if (nowMs < resource.shiftStartMs || nowMs >= resource.shiftEndMs) {
    reasons.push("RESOURCE_OFF_SHIFT");
  }

  if (
    resource.breakStartMs != null &&
    resource.breakEndMs != null &&
    nowMs >= resource.breakStartMs &&
    nowMs < resource.breakEndMs
  ) {
    reasons.push("RESOURCE_ON_BREAK");
  }

  if (resource.status === "OFF_SHIFT") {
    if (!reasons.includes("RESOURCE_OFF_SHIFT")) {
      reasons.push("RESOURCE_OFF_SHIFT");
    }
  } else if (resource.status === "DELAYED") {
    if (
      resource.unavailableUntilMs == null ||
      nowMs < resource.unavailableUntilMs
    ) {
      reasons.push("RESOURCE_DELAYED");
    }
  } else if (resource.status === "DOWN") {
    if (
      resource.unavailableUntilMs == null ||
      nowMs < resource.unavailableUntilMs
    ) {
      reasons.push("RESOURCE_DOWN");
    }
  } else if (resource.status === "BUSY") {
    reasons.push("RESOURCE_BUSY");
  }

  if (resource.activeTaskId != null) {
    if (!reasons.includes("RESOURCE_BUSY")) {
      reasons.push("RESOURCE_BUSY");
    }
  }

  if (resource.reservedByCalledTaskId != null) {
    reasons.push("RESOURCE_RESERVED_CALLED");
  }

  return reasons;
}

export function isResourceCompatible(
  resource: EngineResource,
  task: EngineTask,
): boolean {
  return (
    resource.category === task.requiredCategory &&
    resource.capabilityTestTypeIds.includes(task.testTypeId)
  );
}

export function areDependenciesComplete(task: EngineTask): boolean {
  if (task.dependencyStepIds.length === 0) return true;
  const completed = new Set(task.completedDependencyStepIds);
  return task.dependencyStepIds.every((depId) => completed.has(depId));
}

export function getBusyPatientIds(allTasks: ReadonlyArray<EngineTask>): Set<string> {
  const busy = new Set<string>();
  for (const task of allTasks) {
    if (ACTIVE_PATIENT_STATUSES.has(task.status)) {
      busy.add(task.patientId);
    }
  }
  return busy;
}

export function evaluateAppointmentTiming(
  task: EngineTask,
  nowMs: number,
  policy: SchedulingPolicy,
): {
  isEarlyAppointment: boolean;
  isLateAppointment: boolean;
  inAppointmentWindow: boolean;
} {
  if (task.visitType !== "APPOINTMENT" || task.appointmentAtMs == null) {
    return {
      isEarlyAppointment: false,
      isLateAppointment: false,
      inAppointmentWindow: false,
    };
  }

  if (task.convertedToWalkInAtMs != null) {
    return {
      isEarlyAppointment: false,
      isLateAppointment: true,
      inAppointmentWindow: false,
    };
  }

  const earlyWindowStartMs =
    task.appointmentAtMs - policy.earlyAppointmentWindowMinutes * MS_PER_MINUTE;
  const graceEndMs =
    task.appointmentAtMs + policy.appointmentGraceMinutes * MS_PER_MINUTE;

  const checkInReferenceMs = task.checkedInAtMs ?? nowMs;
  if (checkInReferenceMs > graceEndMs) {
    return {
      isEarlyAppointment: false,
      isLateAppointment: true,
      inAppointmentWindow: false,
    };
  }

  if (nowMs < earlyWindowStartMs && !task.earlyFitApproved) {
    return {
      isEarlyAppointment: true,
      isLateAppointment: false,
      inAppointmentWindow: false,
    };
  }

  const inWindow = nowMs >= earlyWindowStartMs && checkInReferenceMs <= graceEndMs;
  return {
    isEarlyAppointment: false,
    isLateAppointment: false,
    inAppointmentWindow: inWindow,
  };
}

export function computeEffectiveEligibleSinceMs(
  task: EngineTask,
  nowMs: number,
  policy: SchedulingPolicy,
  isLateAppointment: boolean,
): number {
  // Returning no-show tracks eligible wait from the new requeue timestamp;
  // prior wait is represented solely via the capped retainedCreditMinutes.
  if (task.lastRequeuedAtMs != null) {
    return task.lastRequeuedAtMs;
  }

  // Late appointments beyond grace lose appointment credit and count from actual check-in.
  if (isLateAppointment) {
    return task.convertedToWalkInAtMs ?? task.checkedInAtMs ?? task.eligibleSinceMs ?? nowMs;
  }

  if (task.visitType === "APPOINTMENT" && task.appointmentAtMs != null) {
    const earlyWindowStartMs =
      task.appointmentAtMs - policy.earlyAppointmentWindowMinutes * MS_PER_MINUTE;
    const baseEligible = task.eligibleSinceMs ?? task.checkedInAtMs ?? nowMs;
    if (task.earlyFitApproved) {
      return baseEligible;
    }
    return Math.max(baseEligible, earlyWindowStartMs);
  }

  return task.eligibleSinceMs ?? task.checkedInAtMs ?? nowMs;
}

export function evaluateTaskEligibility(
  resource: EngineResource,
  task: EngineTask,
  busyPatientIds: ReadonlySet<string>,
  nowMs: number,
  policy: SchedulingPolicy,
): EligibilityCheckResult {
  const reasons: IneligibilityReason[] = [];

  if (task.visitStatus !== "CHECKED_IN" && task.visitStatus !== "IN_PROGRESS") {
    reasons.push("VISIT_NOT_ACTIVE");
  }

  if (!task.patientPresent) {
    reasons.push("PATIENT_NOT_PRESENT");
  }

  if (busyPatientIds.has(task.patientId)) {
    reasons.push("PATIENT_BUSY_ELSEWHERE");
  }

  if (!STARTABLE_STATUSES.has(task.status)) {
    reasons.push("TASK_NOT_STARTABLE");
  }

  if (!areDependenciesComplete(task)) {
    reasons.push("DEPENDENCY_PENDING");
  }

  if (!isResourceCompatible(resource, task)) {
    reasons.push("RESOURCE_INCOMPATIBLE");
  }

  const resourceReasons = checkResourceAvailability(resource, nowMs);
  for (const r of resourceReasons) {
    if (!reasons.includes(r)) {
      reasons.push(r);
    }
  }

  if (
    task.assignedResourceId != null &&
    task.assignedResourceId !== resource.id &&
    (task.status === "CALLED" || task.status === "IN_PROGRESS")
  ) {
    reasons.push("CONFLICTING_ACTIVE_ASSIGNMENT");
  }

  const timing = evaluateAppointmentTiming(task, nowMs, policy);
  if (timing.isEarlyAppointment) {
    reasons.push("APPOINTMENT_TOO_EARLY");
  }

  const effectiveEligibleSinceMs = computeEffectiveEligibleSinceMs(
    task,
    nowMs,
    policy,
    timing.isLateAppointment,
  );

  return {
    eligible: reasons.length === 0,
    reasons,
    isLateAppointment: timing.isLateAppointment,
    isEarlyAppointment: timing.isEarlyAppointment,
    inAppointmentWindow: timing.inAppointmentWindow,
    effectiveEligibleSinceMs,
  };
}

export interface EligibleEvaluationSummary {
  eligibleTasks: Array<{ task: EngineTask; eligibility: EligibilityCheckResult }>;
  ineligibleCounts: Partial<Record<IneligibilityReason, number>>;
  noEligibleReasons: IneligibilityReason[];
}

export function getEligibleTasks(
  resource: EngineResource,
  allTasks: ReadonlyArray<EngineTask>,
  nowMs: number,
  policy: SchedulingPolicy,
): EligibleEvaluationSummary {
  const busyPatientIds = getBusyPatientIds(allTasks);
  const eligibleTasks: Array<{ task: EngineTask; eligibility: EligibilityCheckResult }> = [];
  const ineligibleCounts: Partial<Record<IneligibilityReason, number>> = {};

  for (const task of allTasks) {
    // Skip terminal tasks from cluttering no-eligible reason counts
    if (
      task.status === "COMPLETED" ||
      task.status === "CANCELLED" ||
      task.status === "NO_SHOW" ||
      task.status === "SKIPPED"
    ) {
      continue;
    }

    const eligibility = evaluateTaskEligibility(
      resource,
      task,
      busyPatientIds,
      nowMs,
      policy,
    );

    if (eligibility.eligible) {
      eligibleTasks.push({ task, eligibility });
    } else {
      for (const reason of eligibility.reasons) {
        ineligibleCounts[reason] = (ineligibleCounts[reason] ?? 0) + 1;
      }
    }
  }

  const resourceReasons = checkResourceAvailability(resource, nowMs);
  const noEligibleReasons: IneligibilityReason[] = [];
  if (eligibleTasks.length === 0) {
    for (const r of resourceReasons) {
      if (!noEligibleReasons.includes(r)) noEligibleReasons.push(r);
    }
    const sorted = Object.entries(ineligibleCounts).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
    for (const [reason] of sorted) {
      const typed = reason as IneligibilityReason;
      if (!noEligibleReasons.includes(typed)) noEligibleReasons.push(typed);
    }
  }

  return { eligibleTasks, ineligibleCounts, noEligibleReasons };
}

/**
 * Controlled early-fit rule (PRD 6.3):
 * Reception may allow an early appointment ONLY when the compatible resource is otherwise idle
 * AND no Tier 0, Tier 1, or due/normal eligible task exists for that resource.
 */
export function canApplyEarlyFit(
  resource: EngineResource,
  candidateTask: EngineTask,
  allTasks: ReadonlyArray<EngineTask>,
  nowMs: number,
  policy: SchedulingPolicy,
): { allowed: boolean; reason: string } {
  const resourceReasons = checkResourceAvailability(resource, nowMs);
  if (resourceReasons.length > 0) {
    return {
      allowed: false,
      reason: `Resource is not currently idle/available (${resourceReasons.join(", ")})`,
    };
  }
  if (!isResourceCompatible(resource, candidateTask)) {
    return {
      allowed: false,
      reason: "Resource does not support the requested service",
    };
  }
  if (!areDependenciesComplete(candidateTask)) {
    return {
      allowed: false,
      reason: "Task dependencies are not complete",
    };
  }
  const busyPatientIds = getBusyPatientIds(allTasks);
  if (busyPatientIds.has(candidateTask.patientId)) {
    return {
      allowed: false,
      reason: "Patient already has another active task",
    };
  }

  const timing = evaluateAppointmentTiming(candidateTask, nowMs, policy);
  if (!timing.isEarlyAppointment) {
    return {
      allowed: false,
      reason: "Task is not outside its early appointment window",
    };
  }

  const otherEligible = getEligibleTasks(
    resource,
    allTasks.filter((t) => t.id !== candidateTask.id),
    nowMs,
    policy,
  );

  if (otherEligible.eligibleTasks.length > 0) {
    return {
      allowed: false,
      reason: "Other eligible patients are waiting for this resource; early fit cannot displace them",
    };
  }

  return {
    allowed: true,
    reason: "Resource would otherwise stay idle with no eligible tasks waiting",
  };
}
