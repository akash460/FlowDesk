import type { SchedulingPolicy } from "./policy";
import { getEligibleTasks } from "./eligibility";
import { compareFifoCandidates, scoreEligibleTask } from "./ranking";
import type { EngineResource, EngineTask } from "./types";

const MS_PER_MINUTE = 60_000;

export type SimulatorPolicyKind = "FIFO" | "FLOWDESK";

export interface SimulatorTaskInput {
  task: EngineTask;
  actualDurationMinutes: number;
  releaseAtMs: number;
}

export interface SimulatorDisruption {
  resourceId: string;
  kind: "DELAY" | "DOWN";
  startMs: number;
  endMs: number;
  reason: string;
}

export interface SimulatorFixture {
  scenarioName: string;
  seed: string;
  startMs: number;
  endMs: number;
  stepMinutes: number;
  resources: ReadonlyArray<EngineResource>;
  tasks: ReadonlyArray<SimulatorTaskInput>;
  disruptions: ReadonlyArray<SimulatorDisruption>;
}

export interface SimulatorTaskOutcome {
  taskId: string;
  visitType: EngineTask["visitType"];
  testTypeCode: string;
  eligibleAtMs: number | null;
  startedAtMs: number | null;
  completedAtMs: number | null;
  waitMinutes: number | null;
  status: "COMPLETED" | "WAITING";
}

export interface SimulatorMetricsSummary {
  policy: SimulatorPolicyKind;
  policyVersion: string;
  seed: string;
  scenarioName: string;
  totalTasks: number;
  completedTasks: number;
  stillWaitingTasks: number;
  meanWaitMinutes: number;
  medianWaitMinutes: number;
  p90WaitMinutes: number;
  maxWaitMinutes: number;
  prolongedWaitCount: number;
  resourceBusyMinutes: number;
  resourceScheduledAvailableMinutes: number;
  utilizationPercent: number;
  avoidableIdleMinutes: number;
  disclaimer: string;
}

export interface SimulatorRunOutput {
  summary: SimulatorMetricsSummary;
  outcomes: SimulatorTaskOutcome[];
}

function cloneResources(resources: ReadonlyArray<EngineResource>): EngineResource[] {
  return resources.map((r) => ({
    ...r,
    capabilityTestTypeIds: [...r.capabilityTestTypeIds],
  }));
}

function percentile(sorted: ReadonlyArray<number>, p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return roundTwo(sorted[idx]!);
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Pure, deterministic, in-memory discrete-event simulator comparing FIFO vs FlowDesk
 * over the exact same fixture stream (PRD Section 10).
 */
export function runQueueSimulation(
  fixture: SimulatorFixture,
  policyKind: SimulatorPolicyKind,
  policy: SchedulingPolicy,
): SimulatorRunOutput {
  const resources = cloneResources(fixture.resources);
  const actualDurationByTaskId = new Map(
    fixture.tasks.map((t) => [t.task.id, t.actualDurationMinutes]),
  );
  const releaseAtByTaskId = new Map(
    fixture.tasks.map((t) => [t.task.id, t.releaseAtMs]),
  );

  // Clone tasks in deterministic ID order so iteration is byte-identical across runs.
  const tasks: EngineTask[] = [...fixture.tasks]
    .sort((a, b) => a.task.id.localeCompare(b.task.id))
    .map((entry) => ({
      ...entry.task,
      status: entry.task.dependencyStepIds.length > 0 ? "BLOCKED" : "READY",
      visitStatus: "REGISTERED",
      patientPresent: false,
      dependencyStepIds: [...entry.task.dependencyStepIds],
      completedDependencyStepIds: [...entry.task.completedDependencyStepIds],
    }));

  const stepMs = fixture.stepMinutes * MS_PER_MINUTE;
  const finishByResourceId = new Map<string, { taskId: string; finishMs: number }>();

  let resourceBusyMinutes = 0;
  let resourceScheduledAvailableMinutes = 0;
  let avoidableIdleMinutes = 0;

  for (let nowMs = fixture.startMs; nowMs <= fixture.endMs; nowMs += stepMs) {
    // 1. Arrive / check in released tasks
    for (const task of tasks) {
      const releaseAt = releaseAtByTaskId.get(task.id) ?? fixture.startMs;
      if (task.visitStatus === "REGISTERED" && nowMs >= releaseAt) {
        task.visitStatus = "CHECKED_IN";
        task.patientPresent = true;
        task.checkedInAtMs = releaseAt;
        if (task.status === "READY" && task.eligibleSinceMs == null) {
          task.eligibleSinceMs = releaseAt;
        }
      }
    }

    // 2. Complete finished active tasks
    const completedIds = new Set<string>();
    for (const [resId, active] of Array.from(finishByResourceId.entries())) {
      if (nowMs >= active.finishMs) {
        const task = tasks.find((t) => t.id === active.taskId);
        const res = resources.find((r) => r.id === resId);
        if (task) {
          task.status = "COMPLETED";
          task.completedAtMs = active.finishMs;
          completedIds.add(task.id);
        }
        if (res) {
          res.activeTaskId = null;
          res.activeTaskTestTypeId = null;
          res.activeTaskStartedAtMs = null;
          if (res.status === "BUSY") res.status = "AVAILABLE";
        }
        finishByResourceId.delete(resId);
      }
    }

    // 3. Unlock tasks whose dependencies finished
    const allCompleted = new Set(
      tasks.filter((t) => t.status === "COMPLETED").map((t) => t.id),
    );
    for (const task of tasks) {
      if (task.status === "BLOCKED") {
        const depsDone = task.dependencyStepIds.every((d) => allCompleted.has(d));
        if (depsDone) {
          task.completedDependencyStepIds = [...task.dependencyStepIds];
          task.status = "READY";
          task.eligibleSinceMs = nowMs;
        }
      }
    }

    // 4. Apply disruptions active at nowMs (without interrupting in-progress service)
    for (const res of resources) {
      const activeDisruption = fixture.disruptions.find(
        (d) => d.resourceId === res.id && nowMs >= d.startMs && nowMs < d.endMs,
      );
      if (activeDisruption) {
        if (res.activeTaskId == null) {
          res.status = activeDisruption.kind === "DELAY" ? "DELAYED" : "DOWN";
          res.unavailableUntilMs = activeDisruption.endMs;
          res.unavailableReason = activeDisruption.reason;
        } else {
          res.unavailableUntilMs = activeDisruption.endMs;
        }
      } else if (res.status === "DELAYED" || res.status === "DOWN") {
        res.status = res.activeTaskId != null ? "BUSY" : "AVAILABLE";
        res.unavailableUntilMs = null;
        res.unavailableReason = null;
      }
    }

    // 5. Assign idle compatible resources using stable resource ID order
    const sortedResources = [...resources].sort((a, b) => a.id.localeCompare(b.id));
    for (const res of sortedResources) {
      const onShift = nowMs >= res.shiftStartMs && nowMs < res.shiftEndMs;
      const disrupted = fixture.disruptions.some(
        (d) => d.resourceId === res.id && nowMs >= d.startMs && nowMs < d.endMs,
      );
      if (onShift && !disrupted && nowMs < fixture.endMs) {
        resourceScheduledAvailableMinutes += fixture.stepMinutes;
      }

      if (res.activeTaskId != null) {
        if (nowMs < fixture.endMs) {
          resourceBusyMinutes += fixture.stepMinutes;
        }
        continue;
      }

      const eligibleSummary = getEligibleTasks(res, tasks, nowMs, policy);
      if (eligibleSummary.eligibleTasks.length === 0) {
        continue;
      }

      // Compute ranking according to selected policy
      const scored = eligibleSummary.eligibleTasks.map(({ task, eligibility }) =>
        scoreEligibleTask(task, eligibility, nowMs, policy),
      );
      scored.sort((a, b) => {
        if (policyKind === "FIFO") {
          return compareFifoCandidates(a, b);
        }
        if (a.tier !== b.tier) return a.tier - b.tier;
        const ap = a.tier === 2 ? a.score.totalScoreMinutes : a.score.effectiveWaitMinutes;
        const bp = b.tier === 2 ? b.score.totalScoreMinutes : b.score.effectiveWaitMinutes;
        if (ap !== bp) return bp - ap;
        if (a.checkedInAtMs !== b.checkedInAtMs) return a.checkedInAtMs - b.checkedInAtMs;
        const aa = a.appointmentAtMs ?? Number.POSITIVE_INFINITY;
        const ba = b.appointmentAtMs ?? Number.POSITIVE_INFINITY;
        if (aa !== ba) return aa - ba;
        return a.taskId.localeCompare(b.taskId);
      });

      const chosen = scored[0];
      if (!chosen) continue;

      const targetTask = tasks.find((t) => t.id === chosen.taskId)!;
      const durMinutes =
        actualDurationByTaskId.get(targetTask.id) ?? targetTask.expectedDurationMinutes;

      targetTask.status = "IN_PROGRESS";
      targetTask.visitStatus = "IN_PROGRESS";
      targetTask.startedAtMs = nowMs;
      targetTask.assignedResourceId = res.id;

      res.status = "BUSY";
      res.activeTaskId = targetTask.id;
      res.activeTaskTestTypeId = targetTask.testTypeId;
      res.activeTaskStartedAtMs = nowMs;

      finishByResourceId.set(res.id, {
        taskId: targetTask.id,
        finishMs: nowMs + durMinutes * MS_PER_MINUTE,
      });
      if (nowMs < fixture.endMs) {
        resourceBusyMinutes += fixture.stepMinutes;
      }
    }

    // Track avoidable idle: resource available, idle after assignment pass, yet eligible task existed
    if (nowMs < fixture.endMs) {
      for (const res of sortedResources) {
        if (res.status === "AVAILABLE" && res.activeTaskId == null) {
          const check = getEligibleTasks(res, tasks, nowMs, policy);
          if (check.eligibleTasks.length > 0) {
            avoidableIdleMinutes += fixture.stepMinutes;
          }
        }
      }
    }
  }

  const outcomes: SimulatorTaskOutcome[] = tasks.map((task) => {
    const waitMs =
      task.startedAtMs != null && task.eligibleSinceMs != null
        ? Math.max(0, task.startedAtMs - task.eligibleSinceMs)
        : task.eligibleSinceMs != null
          ? Math.max(0, fixture.endMs - task.eligibleSinceMs)
          : null;
    return {
      taskId: task.id,
      visitType: task.visitType,
      testTypeCode: task.testTypeCode,
      eligibleAtMs: task.eligibleSinceMs ?? null,
      startedAtMs: task.startedAtMs ?? null,
      completedAtMs: task.completedAtMs ?? null,
      waitMinutes: waitMs != null ? roundTwo(waitMs / MS_PER_MINUTE) : null,
      status: task.status === "COMPLETED" ? "COMPLETED" : "WAITING",
    };
  });

  const waits = outcomes
    .map((o) => o.waitMinutes)
    .filter((w): w is number => w !== null)
    .sort((a, b) => a - b);

  const completedTasks = outcomes.filter((o) => o.status === "COMPLETED").length;
  const meanWaitMinutes =
    waits.length > 0
      ? roundTwo(waits.reduce((sum, w) => sum + w, 0) / waits.length)
      : 0;
  const maxWaitMinutes = waits.length > 0 ? waits[waits.length - 1]! : 0;
  const prolongedWaitCount = waits.filter(
    (w) => w >= policy.prolongedWaitTierMinutes,
  ).length;
  const utilizationPercent =
    resourceScheduledAvailableMinutes > 0
      ? roundTwo(
          Math.min(
            100,
            (resourceBusyMinutes / resourceScheduledAvailableMinutes) * 100,
          ),
        )
      : 0;

  return {
    summary: {
      policy: policyKind,
      policyVersion: policy.policyVersion,
      seed: fixture.seed,
      scenarioName: fixture.scenarioName,
      totalTasks: tasks.length,
      completedTasks,
      stillWaitingTasks: tasks.length - completedTasks,
      meanWaitMinutes,
      medianWaitMinutes: percentile(waits, 50),
      p90WaitMinutes: percentile(waits, 90),
      maxWaitMinutes,
      prolongedWaitCount,
      resourceBusyMinutes,
      resourceScheduledAvailableMinutes,
      utilizationPercent,
      avoidableIdleMinutes,
      disclaimer:
        "Simulation results on fictional sample data; not production or clinical outcome evidence.",
    },
    outcomes,
  };
}
