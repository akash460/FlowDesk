import type { SchedulingPolicy } from "./policy";
import { isResourceCompatible } from "./eligibility";
import type {
  DurationStatsMap,
  EngineResource,
  EngineTask,
  EtaRangeResult,
} from "./types";

const MS_PER_MINUTE = 60_000;

export interface DurationEstimate {
  minutes: number;
  limitedHistory: boolean;
  sampleCount: number;
}

/**
 * Step 1 of PRD 8.3:
 * Use mean of the last `rollingDurationWindow` completed samples when >= `rollingDurationMinSamples`.
 * Otherwise fall back to configured expected duration with `limitedHistory = true`.
 */
export function resolveDurationEstimate(
  testTypeId: string,
  configuredMinutes: number,
  durationStats: DurationStatsMap,
  policy: SchedulingPolicy,
): DurationEstimate {
  const allSamples = durationStats[testTypeId] ?? [];
  const validSamples = allSamples.filter((n) => Number.isFinite(n) && n > 0);
  const windowSamples = validSamples.slice(-policy.rollingDurationWindow);

  if (windowSamples.length >= policy.rollingDurationMinSamples) {
    const sum = windowSamples.reduce((acc, value) => acc + value, 0);
    return {
      minutes: sum / windowSamples.length,
      limitedHistory: false,
      sampleCount: windowSamples.length,
    };
  }

  return {
    minutes: configuredMinutes,
    limitedHistory: true,
    sampleCount: windowSamples.length,
  };
}

/**
 * Step 2 of PRD 8.3:
 * Compute finite availability instant (ms) for a resource, or POSITIVE_INFINITY if unknown outage/delay.
 */
export function computeResourceAvailableAtMs(
  resource: EngineResource,
  nowMs: number,
  fallbackTaskDurationMinutes: number,
  durationStats: DurationStatsMap,
  policy: SchedulingPolicy,
): number {
  let baseAvailableAtMs = Math.max(nowMs, resource.shiftStartMs);

  // If on shift is completely ended without next shift metadata, treat as unavailable.
  if (nowMs >= resource.shiftEndMs) {
    return Number.POSITIVE_INFINITY;
  }

  if (
    resource.breakStartMs != null &&
    resource.breakEndMs != null &&
    nowMs >= resource.breakStartMs &&
    nowMs < resource.breakEndMs
  ) {
    baseAvailableAtMs = Math.max(baseAvailableAtMs, resource.breakEndMs);
  }

  if (resource.status === "OFF_SHIFT") {
    return Number.POSITIVE_INFINITY;
  }

  if (resource.status === "DOWN" || resource.status === "DELAYED") {
    if (resource.unavailableUntilMs == null) {
      return Number.POSITIVE_INFINITY;
    }
    baseAvailableAtMs = Math.max(baseAvailableAtMs, resource.unavailableUntilMs);
  }

  if (resource.activeTaskId != null && resource.activeTaskStartedAtMs != null) {
    const activeTypeId = resource.activeTaskTestTypeId ?? "";
    const activeEstimate = activeTypeId
      ? resolveDurationEstimate(
          activeTypeId,
          fallbackTaskDurationMinutes,
          durationStats,
          policy,
        ).minutes
      : fallbackTaskDurationMinutes;
    const elapsedMinutes = Math.max(
      0,
      (nowMs - resource.activeTaskStartedAtMs) / MS_PER_MINUTE,
    );
    const remainingMinutes = Math.max(
      activeEstimate - elapsedMinutes,
      policy.etaMinRemainingMinutes,
    );
    const activeFinishMs = nowMs + remainingMinutes * MS_PER_MINUTE;
    baseAvailableAtMs = Math.max(baseAvailableAtMs, activeFinishMs);
  } else if (resource.reservedByCalledTaskId != null) {
    // Called patient holds the resource for at least the remaining minimum buffer.
    const reserveMs = nowMs + policy.etaMinRemainingMinutes * MS_PER_MINUTE;
    baseAvailableAtMs = Math.max(baseAvailableAtMs, reserveMs);
  }

  return baseAvailableAtMs;
}

export function formatEtaDisplay(lowerMinutes: number, upperMinutes: number): string {
  if (upperMinutes <= 5) {
    return "Next up (0–5 min)";
  }
  return `About ${lowerMinutes}–${upperMinutes} min (estimate)`;
}

export interface CalculateEtaOptions {
  /** Predecessor tasks referenced by `task.dependencyStepIds` (if unfinished) */
  predecessorTasks?: ReadonlyArray<EngineTask>;
  /** Same patient's earlier-routed tasks finish instant (ms), if any */
  patientEarlierFinishMs?: number | null;
  /** Optional map of active task expected durations by testTypeId */
  configuredDurationsByTestTypeId?: Readonly<Record<string, number>>;
}

/**
 * Deterministic ETA range calculation (PRD Section 8.3).
 * Matches exact test vectors E1–E11.
 */
export function calculateEtaRange(
  task: EngineTask,
  tasksAhead: ReadonlyArray<EngineTask>,
  resources: ReadonlyArray<EngineResource>,
  durationStats: DurationStatsMap,
  nowMs: number,
  policy: SchedulingPolicy,
  options: CalculateEtaOptions = {},
  depth = 0,
): EtaRangeResult {
  // Guard against cyclic dependency inputs even though repositories enforce acyclic graphs.
  if (depth > 20) {
    return {
      unavailable: true,
      reason: "DEPENDENCY_ETA_UNAVAILABLE",
      displayText: "ETA unavailable — waiting for prerequisite",
      limitedHistory: true,
    };
  }

  const targetDuration = resolveDurationEstimate(
    task.testTypeId,
    task.expectedDurationMinutes,
    durationStats,
    policy,
  );

  // Filter compatible resources and compute their initial availability.
  const compatible = resources.filter((res) => isResourceCompatible(res, task));
  if (compatible.length === 0) {
    return {
      unavailable: true,
      reason: "RESOURCE_UNAVAILABLE",
      displayText: "ETA unavailable — waiting for compatible resource",
      limitedHistory: targetDuration.limitedHistory,
    };
  }

  const availabilityById = new Map<string, number>();
  let hasFiniteCompatible = false;

  for (const res of compatible) {
    const activeFallback =
      (res.activeTaskTestTypeId
        ? options.configuredDurationsByTestTypeId?.[res.activeTaskTestTypeId]
        : undefined) ?? task.expectedDurationMinutes;
    const avail = computeResourceAvailableAtMs(
      res,
      nowMs,
      activeFallback,
      durationStats,
      policy,
    );
    availabilityById.set(res.id, avail);
    if (Number.isFinite(avail)) {
      hasFiniteCompatible = true;
    }
  }

  if (!hasFiniteCompatible) {
    return {
      unavailable: true,
      reason: "RESOURCE_UNAVAILABLE",
      displayText: "ETA unavailable — waiting for compatible resource",
      limitedHistory: targetDuration.limitedHistory,
    };
  }

  // Check unfinished predecessor dependencies.
  const completedDeps = new Set(task.completedDependencyStepIds);
  const unfinishedDepIds = task.dependencyStepIds.filter(
    (id) => !completedDeps.has(id),
  );
  let latestPredecessorFinishMs = nowMs;

  if (unfinishedDepIds.length > 0) {
    const predMap = new Map(
      (options.predecessorTasks ?? []).map((p) => [p.id, p]),
    );
    for (const depId of unfinishedDepIds) {
      const predTask = predMap.get(depId);
      if (!predTask) {
        return {
          unavailable: true,
          reason: "DEPENDENCY_ETA_UNAVAILABLE",
          displayText: "ETA unavailable — waiting for prerequisite",
          limitedHistory: targetDuration.limitedHistory,
        };
      }
      if (predTask.status === "COMPLETED") continue;
      if (
        predTask.status === "CANCELLED" ||
        predTask.status === "NO_SHOW" ||
        predTask.status === "SKIPPED"
      ) {
        return {
          unavailable: true,
          reason: "DEPENDENCY_ETA_UNAVAILABLE",
          displayText: "ETA unavailable — waiting for prerequisite",
          limitedHistory: targetDuration.limitedHistory,
        };
      }

      if (predTask.status === "IN_PROGRESS" && predTask.startedAtMs != null) {
        const predDuration = resolveDurationEstimate(
          predTask.testTypeId,
          predTask.expectedDurationMinutes,
          durationStats,
          policy,
        ).minutes;
        const elapsed = Math.max(0, (nowMs - predTask.startedAtMs) / MS_PER_MINUTE);
        const remaining = Math.max(predDuration - elapsed, policy.etaMinRemainingMinutes);
        latestPredecessorFinishMs = Math.max(
          latestPredecessorFinishMs,
          nowMs + remaining * MS_PER_MINUTE,
        );
      } else {
        const predEta = calculateEtaRange(
          predTask,
          [],
          resources,
          durationStats,
          nowMs,
          policy,
          options,
          depth + 1,
        );
        if (predEta.unavailable) {
          return {
            unavailable: true,
            reason: "DEPENDENCY_ETA_UNAVAILABLE",
            displayText: "ETA unavailable — waiting for prerequisite",
            limitedHistory: targetDuration.limitedHistory,
          };
        }
        latestPredecessorFinishMs = Math.max(
          latestPredecessorFinishMs,
          predEta.estimatedFinishMs,
        );
      }
    }
  }

  // Greedy list scheduling: simulate tasksAhead in rank order across all resources.
  // Track availability for ALL resources that might serve tasksAhead (not just target's compatible set).
  const simAvailability = new Map<string, number>();
  for (const res of resources) {
    if (availabilityById.has(res.id)) {
      simAvailability.set(res.id, availabilityById.get(res.id)!);
    } else {
      const activeFallback =
        (res.activeTaskTestTypeId
          ? options.configuredDurationsByTestTypeId?.[res.activeTaskTestTypeId]
          : undefined) ?? task.expectedDurationMinutes;
      simAvailability.set(
        res.id,
        computeResourceAvailableAtMs(
          res,
          nowMs,
          activeFallback,
          durationStats,
          policy,
        ),
      );
    }
  }

  for (const ahead of tasksAhead) {
    if (ahead.id === task.id) continue;
    const aheadCompatible = resources.filter((res) =>
      isResourceCompatible(res, ahead),
    );
    if (aheadCompatible.length === 0) continue;

    // Select compatible resource with smallest current availableAt; tie-break by stable resource ID.
    let bestResId: string | null = null;
    let bestAvail = Number.POSITIVE_INFINITY;
    for (const res of aheadCompatible) {
      const avail = simAvailability.get(res.id) ?? Number.POSITIVE_INFINITY;
      if (!Number.isFinite(avail)) continue;
      if (
        avail < bestAvail ||
        (avail === bestAvail && (bestResId === null || res.id.localeCompare(bestResId) < 0))
      ) {
        bestAvail = avail;
        bestResId = res.id;
      }
    }

    if (bestResId !== null && Number.isFinite(bestAvail)) {
      const aheadDur = resolveDurationEstimate(
        ahead.testTypeId,
        ahead.expectedDurationMinutes,
        durationStats,
        policy,
      ).minutes;
      simAvailability.set(bestResId, bestAvail + aheadDur * MS_PER_MINUTE);
    }
  }

  // Earliest compatible resource availability for target task after tasksAhead.
  let earliestTargetResMs = Number.POSITIVE_INFINITY;
  for (const res of compatible) {
    const avail = simAvailability.get(res.id) ?? Number.POSITIVE_INFINITY;
    if (avail < earliestTargetResMs) {
      earliestTargetResMs = avail;
    }
  }

  if (!Number.isFinite(earliestTargetResMs)) {
    return {
      unavailable: true,
      reason: "RESOURCE_UNAVAILABLE",
      displayText: "ETA unavailable — waiting for compatible resource",
      limitedHistory: targetDuration.limitedHistory,
    };
  }

  const targetStartMs = Math.max(
    earliestTargetResMs,
    latestPredecessorFinishMs,
    options.patientEarlierFinishMs ?? nowMs,
  );
  const expectedWaitMinutes = Math.max(0, (targetStartMs - nowMs) / MS_PER_MINUTE);
  const ratio = targetDuration.limitedHistory
    ? policy.etaLimitedHistoryBufferRatio
    : policy.etaBufferRatio;
  const bufferMinutes = Math.max(policy.etaMinBufferMinutes, ratio * expectedWaitMinutes);
  const rounding = policy.etaRoundingMinutes;

  const lowerMinutes =
    Math.floor(Math.max(0, expectedWaitMinutes - bufferMinutes) / rounding) * rounding;
  const upperMinutes =
    Math.ceil((expectedWaitMinutes + bufferMinutes) / rounding) * rounding;

  const estimatedFinishMs = targetStartMs + targetDuration.minutes * MS_PER_MINUTE;

  return {
    unavailable: false,
    expectedWaitMinutes: Math.round(expectedWaitMinutes * 100) / 100,
    bufferMinutes: Math.round(bufferMinutes * 100) / 100,
    lowerMinutes,
    upperMinutes,
    estimatedStartMs: targetStartMs,
    estimatedFinishMs,
    limitedHistory: targetDuration.limitedHistory,
    sampleCount: targetDuration.sampleCount,
    displayText: formatEtaDisplay(lowerMinutes, upperMinutes),
  };
}
