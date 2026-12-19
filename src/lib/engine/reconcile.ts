import type { SchedulingPolicy } from "./policy";
import { areDependenciesComplete } from "./eligibility";
import type {
  EngineResource,
  EngineTask,
  ReconcileResult,
  ReconcileTransition,
} from "./types";

const MS_PER_MINUTE = 60_000;

/**
 * Pure, idempotent time reconciliation (PRD 6.10).
 * Running this twice at the exact same `nowMs` produces zero transitions on the second call.
 */
export function reconcileState(
  tasks: ReadonlyArray<EngineTask>,
  resources: ReadonlyArray<EngineResource>,
  nowMs: number,
  policy: SchedulingPolicy,
): ReconcileResult {
  const transitions: ReconcileTransition[] = [];
  const holdMs = policy.noShowHoldMinutes * MS_PER_MINUTE;

  const updatedTasks = tasks.map((task) => ({ ...task }));
  const updatedResources = resources.map((res) => ({ ...res }));
  const resourceMap = new Map(updatedResources.map((r) => [r.id, r]));

  // 1. Expire CALLED tasks whose operational-time no-show hold has elapsed.
  for (const task of updatedTasks) {
    if (task.status !== "CALLED" || task.calledAtMs == null) continue;
    const expiresAtMs = task.noShowHoldExpiresAtMs ?? task.calledAtMs + holdMs;
    if (nowMs >= expiresAtMs) {
      const releasedResId = task.assignedResourceId ?? undefined;
      task.status = "NO_SHOW";
      task.assignedResourceId = null;
      task.noShowHoldExpiresAtMs = expiresAtMs;

      if (releasedResId) {
        const res = resourceMap.get(releasedResId);
        if (res && res.reservedByCalledTaskId === task.id) {
          res.reservedByCalledTaskId = null;
          if (res.status === "BUSY" && res.activeTaskId == null) {
            res.status = "AVAILABLE";
          }
        }
      }

      transitions.push({
        kind: "NO_SHOW_EXPIRED",
        entityId: task.id,
        resourceId: releasedResId,
        atMs: nowMs,
        reason: `No-show hold of ${policy.noShowHoldMinutes} min expired after call`,
      });
    }
  }

  // 2. Recover resources whose known delay or outage end has passed.
  for (const res of updatedResources) {
    if (
      (res.status === "DELAYED" || res.status === "DOWN") &&
      res.unavailableUntilMs != null &&
      nowMs >= res.unavailableUntilMs
    ) {
      const priorStatus = res.status;
      res.status =
        res.activeTaskId != null || res.reservedByCalledTaskId != null
          ? "BUSY"
          : "AVAILABLE";
      res.unavailableUntilMs = null;
      res.unavailableReason = null;

      transitions.push({
        kind: "RESOURCE_RECOVERED",
        entityId: res.id,
        resourceId: res.id,
        atMs: nowMs,
        reason: `${priorStatus} window ended; resource returned to ${res.status}`,
      });
    }
  }

  // 3. Promote BLOCKED tasks to READY once all prerequisite dependencies are complete.
  //    Wait: derive live completed dependency set from current task statuses so a single reconcile stays consistent.
  const completedTaskIds = new Set(
    updatedTasks.filter((t) => t.status === "COMPLETED").map((t) => t.id),
  );

  for (const task of updatedTasks) {
    if (
      task.visitStatus !== "CHECKED_IN" &&
      task.visitStatus !== "IN_PROGRESS"
    ) {
      continue;
    }

    const mergedCompleted = Array.from(
      new Set([
        ...task.completedDependencyStepIds,
        ...task.dependencyStepIds.filter((depId) => completedTaskIds.has(depId)),
      ]),
    );
    task.completedDependencyStepIds = mergedCompleted;

    if (task.status === "BLOCKED" && areDependenciesComplete(task)) {
      task.status = "READY";
      if (task.eligibleSinceMs == null) {
        task.eligibleSinceMs = task.checkedInAtMs ?? nowMs;
      }
      transitions.push({
        kind: "TASK_BECAME_READY",
        entityId: task.id,
        atMs: nowMs,
        reason: "All prerequisite dependencies completed",
      });
    } else if (
      (task.status === "READY" || task.status === "WAITING") &&
      !areDependenciesComplete(task)
    ) {
      task.status = "BLOCKED";
      transitions.push({
        kind: "TASK_BLOCKED_BY_DEPENDENCY",
        entityId: task.id,
        atMs: nowMs,
        reason: "Prerequisite dependency is not complete",
      });
    }
  }

  return {
    nowMs,
    transitions,
    updatedTasks,
    updatedResources,
  };
}
