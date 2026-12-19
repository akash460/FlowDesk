import type { SchedulingPolicy } from "./policy";
import { areDependenciesComplete, isResourceCompatible } from "./eligibility";
import { computeResourceAvailableAtMs } from "./eta";
import type {
  DurationStatsMap,
  EngineResource,
  EngineTask,
  RoutedTaskRecommendation,
} from "./types";

const MS_PER_MINUTE = 60_000;

/**
 * Smart multi-test routing for one patient (PRD 3.5 & 6.7):
 * - Consider only active/startable tasks for this patient.
 * - Dependencies must be complete before recommending a step.
 * - Prefer the task whose compatible resource is free now or has the shortest wait.
 * - Tie-break: longer expected duration first, then stable task ID.
 */
export function recommendPatientOrder(
  patientTasks: ReadonlyArray<EngineTask>,
  resources: ReadonlyArray<EngineResource>,
  nowMs: number,
  policy: SchedulingPolicy,
  durationStats: DurationStatsMap = {},
  queueAheadMinutesByResourceId: Readonly<Record<string, number>> = {},
): RoutedTaskRecommendation[] {
  const activeOrPending = patientTasks.filter(
    (t) =>
      t.status !== "COMPLETED" &&
      t.status !== "CANCELLED" &&
      t.status !== "NO_SHOW" &&
      t.status !== "SKIPPED",
  );

  // If the patient is already CALLED or IN_PROGRESS on a task, that step is strictly first.
  const currentlyActive = activeOrPending.find(
    (t) => t.status === "CALLED" || t.status === "IN_PROGRESS",
  );

  const startable: RoutedTaskRecommendation[] = [];
  const blocked: RoutedTaskRecommendation[] = [];
  const unavailable: RoutedTaskRecommendation[] = [];

  for (const task of activeOrPending) {
    if (currentlyActive && task.id === currentlyActive.id) {
      const res = resources.find((r) => r.id === task.assignedResourceId) ?? null;
      startable.unshift({
        taskId: task.id,
        testTypeId: task.testTypeId,
        testTypeCode: task.testTypeCode,
        testTypeName: task.testTypeName,
        compatibleResourceCount: res ? 1 : 0,
        estimatedWaitToStartMinutes: 0,
        expectedDurationMinutes: task.expectedDurationMinutes,
        selectedResourceId: res?.id ?? null,
        selectedResourceRoomLabel: res?.roomLabel ?? null,
        status: "RECOMMENDED_NEXT",
        instructionText:
          task.status === "CALLED"
            ? `Go to ${task.testTypeName}${res ? `, ${res.roomLabel}` : ""} now`
            : `Currently in progress: ${task.testTypeName}${res ? ` (${res.roomLabel})` : ""}`,
      });
      continue;
    }

    if (!areDependenciesComplete(task)) {
      blocked.push({
        taskId: task.id,
        testTypeId: task.testTypeId,
        testTypeCode: task.testTypeCode,
        testTypeName: task.testTypeName,
        compatibleResourceCount: resources.filter((r) => isResourceCompatible(r, task))
          .length,
        estimatedWaitToStartMinutes: Number.POSITIVE_INFINITY,
        expectedDurationMinutes: task.expectedDurationMinutes,
        selectedResourceId: null,
        selectedResourceRoomLabel: null,
        status: "BLOCKED_DEPENDENCY",
        instructionText: `Waiting for prerequisite step before ${task.testTypeName}`,
      });
      continue;
    }

    const compatible = resources.filter((r) => isResourceCompatible(r, task));
    let bestResource: EngineResource | null = null;
    let bestWaitMinutes = Number.POSITIVE_INFINITY;

    for (const res of compatible) {
      const baseAvailMs = computeResourceAvailableAtMs(
        res,
        nowMs,
        task.expectedDurationMinutes,
        durationStats,
        policy,
      );
      if (!Number.isFinite(baseAvailMs)) continue;
      const queuedMinutes = queueAheadMinutesByResourceId[res.id] ?? 0;
      const waitMin =
        Math.max(0, (baseAvailMs - nowMs) / MS_PER_MINUTE) + queuedMinutes;

      if (
        waitMin < bestWaitMinutes ||
        (waitMin === bestWaitMinutes &&
          bestResource !== null &&
          res.id.localeCompare(bestResource.id) < 0)
      ) {
        bestWaitMinutes = waitMin;
        bestResource = res;
      }
    }

    if (!bestResource || !Number.isFinite(bestWaitMinutes)) {
      unavailable.push({
        taskId: task.id,
        testTypeId: task.testTypeId,
        testTypeCode: task.testTypeCode,
        testTypeName: task.testTypeName,
        compatibleResourceCount: compatible.length,
        estimatedWaitToStartMinutes: Number.POSITIVE_INFINITY,
        expectedDurationMinutes: task.expectedDurationMinutes,
        selectedResourceId: null,
        selectedResourceRoomLabel: null,
        status: "RESOURCE_UNAVAILABLE",
        instructionText: `${task.testTypeName} is waiting for a compatible resource to become available`,
      });
      continue;
    }

    startable.push({
      taskId: task.id,
      testTypeId: task.testTypeId,
      testTypeCode: task.testTypeCode,
      testTypeName: task.testTypeName,
      compatibleResourceCount: compatible.length,
      estimatedWaitToStartMinutes: Math.round(bestWaitMinutes * 100) / 100,
      expectedDurationMinutes: task.expectedDurationMinutes,
      selectedResourceId: bestResource.id,
      selectedResourceRoomLabel: bestResource.roomLabel,
      status: "WAITING_LATER",
      instructionText:
        bestWaitMinutes <= 0
          ? `${task.testTypeName} is available next at ${bestResource.roomLabel}`
          : `Please wait here, ${task.testTypeName} is next`,
    });
  }

  // Sort eligible non-active tasks: shorter wait -> longer expected duration -> stable task ID.
  const toSort = currentlyActive ? startable.slice(1) : startable;
  toSort.sort((a, b) => {
    if (a.estimatedWaitToStartMinutes !== b.estimatedWaitToStartMinutes) {
      return a.estimatedWaitToStartMinutes - b.estimatedWaitToStartMinutes;
    }
    if (a.expectedDurationMinutes !== b.expectedDurationMinutes) {
      return b.expectedDurationMinutes - a.expectedDurationMinutes;
    }
    return a.taskId.localeCompare(b.taskId);
  });

  const sortedStartable = currentlyActive ? [startable[0]!, ...toSort] : toSort;

  if (!currentlyActive && sortedStartable.length > 0) {
    const first = sortedStartable[0]!;
    first.status = "RECOMMENDED_NEXT";
    // Never direct a WAITING patient to walk into a room before reception formally calls them.
    first.instructionText =
      first.estimatedWaitToStartMinutes <= 0 && first.selectedResourceRoomLabel
        ? `Please wait to be called — next step is ${first.testTypeName} (${first.selectedResourceRoomLabel})`
        : `Please wait here, ${first.testTypeName} is next`;
  }

  return [...sortedStartable, ...unavailable, ...blocked];
}
