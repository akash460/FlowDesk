import { StepStatus } from "@prisma/client";
import { makeIstInstant } from "@/lib/clock";
import { getDb } from "@/lib/db";
import { loadEngineSnapshot } from "@/server/domain-mappers";
import { runLazyReconcile } from "./reconcileService";

export interface ResourceIdleBreakdown {
  resourceId: string;
  resourceCode: string;
  resourceName: string;
  category: "DOCTOR" | "STATION";
  busyMinutes: number;
  avoidableIdleMinutes: number;
  capabilityMismatchMinutes: number;
  dependencyBlockedMinutes: number;
  patientUnavailableMinutes: number;
  downOrDelayedMinutes: number;
  noDemandMinutes: number;
  utilizationPercent: number;
}

export async function getOverviewSummary() {
  const db = getDb();
  const { context } = await runLazyReconcile(db);
  const demoFilter = context.mode === "DEMO" ? context.activeRunId : undefined;
  const nowMs = context.operationalNow.getTime();

  const snapshot = await loadEngineSnapshot(db, context.dayKey, demoFilter);

  const visitWhere = {
    visitDay: context.dayKey,
    ...(demoFilter ? { simulationRunId: demoFilter } : {}),
  };

  const [visitsToday, cancelledVisits, recentEvents] = await Promise.all([
    db.visit.count({ where: visitWhere }),
    db.visit.count({ where: { ...visitWhere, status: "CANCELLED" } }),
    db.eventLog.findMany({
      where: demoFilter ? { simulationRunId: demoFilter } : undefined,
      orderBy: [{ recordedAt: "desc" }, { id: "desc" }],
      take: 10,
      include: {
        actor: { select: { displayName: true, role: true } },
      },
    }),
  ]);

  let waitingReady = 0;
  let blocked = 0;
  let calledOrInProgress = 0;
  let completed = 0;
  let urgentActive = 0;
  let noShows = 0;
  const waits: number[] = [];
  const queueByTest = new Map<string, { code: string; name: string; count: number }>();

  for (const t of snapshot.engineTasks) {
    if (t.status === "READY" || t.status === "WAITING") {
      waitingReady += 1;
      if (t.urgent) urgentActive += 1;
      const w =
        t.eligibleSinceMs != null ? Math.max(0, (nowMs - t.eligibleSinceMs) / 60_000) : 0;
      waits.push(w);
      const entry = queueByTest.get(t.testTypeCode) ?? {
        code: t.testTypeCode,
        name: t.testTypeName,
        count: 0,
      };
      entry.count += 1;
      queueByTest.set(t.testTypeCode, entry);
    } else if (t.status === "BLOCKED") {
      if (t.visitStatus === "CHECKED_IN" || t.visitStatus === "IN_PROGRESS") {
        blocked += 1;
      }
    } else if (t.status === "CALLED" || t.status === "IN_PROGRESS") {
      calledOrInProgress += 1;
      if (t.urgent) urgentActive += 1;
    } else if (t.status === "COMPLETED") {
      completed += 1;
    } else if (t.status === "NO_SHOW") {
      noShows += 1;
    }
  }

  const avgCurrentWait =
    waits.length > 0
      ? Math.round((waits.reduce((s, x) => s + x, 0) / waits.length) * 10) / 10
      : 0;
  const longestCurrentWait =
    waits.length > 0 ? Math.round(Math.max(...waits) * 10) / 10 : 0;

  const doctorsTotal = snapshot.engineResources.filter((r) => r.category === "DOCTOR").length;
  const doctorsAvailable = snapshot.engineResources.filter(
    (r) => r.category === "DOCTOR" && r.status === "AVAILABLE",
  ).length;
  const stationsTotal = snapshot.engineResources.filter((r) => r.category === "STATION").length;
  const stationsAvailable = snapshot.engineResources.filter(
    (r) => r.category === "STATION" && r.status === "AVAILABLE",
  ).length;
  const openDisruptions = snapshot.engineResources.filter(
    (r) => r.status === "DOWN" || r.status === "DELAYED",
  );

  return {
    clock: {
      mode: context.mode,
      dayKey: context.dayKey,
      operationalNow: context.operationalNow.toISOString(),
      snapshotName: context.snapshotName,
    },
    kpis: {
      visitsToday,
      waitingReady,
      blocked,
      calledOrInProgress,
      completed,
      urgentActive,
      noShows,
      cancelledVisits,
      avgCurrentWaitMinutes: avgCurrentWait,
      longestCurrentWaitMinutes: longestCurrentWait,
      doctorsAvailable,
      doctorsTotal,
      stationsAvailable,
      stationsTotal,
      openDisruptionsCount: openDisruptions.length,
    },
    openDisruptions: openDisruptions.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      category: r.category,
      status: r.status,
      reason: r.unavailableReason,
      until: r.unavailableUntilMs ? new Date(r.unavailableUntilMs).toISOString() : null,
    })),
    queueByTest: Array.from(queueByTest.values()).sort((a, b) => b.count - a.count),
    recentEvents: recentEvents.map((e) => ({
      id: e.id,
      eventType: e.eventType,
      entityType: e.entityType,
      reason: e.reason,
      actorName: e.actor?.displayName ?? "System",
      actorRole: e.actorRole ?? "SYSTEM",
      occurredAt: e.occurredAt.toISOString(),
      recordedAt: e.recordedAt.toISOString(),
    })),
  };
}

/**
 * Manager Insights & "Avoidable Idle Minutes" (PRD 3.6 & 18).
 * Computed strictly from stored database steps, resources, and EventLog outage/delay records.
 * Never returns hardcoded or invented metrics.
 */
export async function getManagerInsights() {
  const db = getDb();
  const { context } = await runLazyReconcile(db);
  const demoFilter = context.mode === "DEMO" ? context.activeRunId : undefined;

  const snapshot = await loadEngineSnapshot(db, context.dayKey, demoFilter);
  const dayStartMs = makeIstInstant(context.dayKey, 8, 0).getTime();
  const endMs = Math.max(dayStartMs + 60_000, context.operationalNow.getTime());
  const sampleStepMin = 5;

  // Gather disruption intervals recorded in EventLog (doctor delays / station outages)
  const disruptionEvents = await db.eventLog.findMany({
    where: {
      eventType: { in: ["RESOURCE_OUTAGE_RECORDED", "DOCTOR_DELAY_RECORDED"] },
      ...(demoFilter ? { simulationRunId: demoFilter } : {}),
    },
    select: { entityId: true, metadata: true, occurredAt: true },
  });

  const disruptionIntervalsByRes = new Map<string, Array<{ fromMs: number; untilMs: number }>>();
  for (const ev of disruptionEvents) {
    const meta = ev.metadata as Record<string, unknown> | null;
    const fromStr = typeof meta?.from === "string" ? meta.from : null;
    const untilStr = typeof meta?.until === "string" ? meta.until : null;
    const fromMs = fromStr ? new Date(fromStr).getTime() : ev.occurredAt.getTime();
    const untilMs = untilStr ? new Date(untilStr).getTime() : endMs;
    const list = disruptionIntervalsByRes.get(ev.entityId) ?? [];
    list.push({ fromMs, untilMs });
    disruptionIntervalsByRes.set(ev.entityId, list);
  }

  // Build per-resource breakdown in 5-minute buckets over [08:00, operationalNow]
  const breakdowns: ResourceIdleBreakdown[] = [];
  let totalAvoidableIdleMinutes = 0;

  for (const res of snapshot.engineResources) {
    let busyMinutes = 0;
    let avoidableIdleMinutes = 0;
    let capabilityMismatchMinutes = 0;
    let dependencyBlockedMinutes = 0;
    let patientUnavailableMinutes = 0;
    let downOrDelayedMinutes = 0;
    let noDemandMinutes = 0;

    const mySteps = snapshot.rawSteps.filter((s) => s.assignedResourceId === res.id);
    const disruptions = disruptionIntervalsByRes.get(res.id) ?? [];

    for (let t = dayStartMs; t < endMs; t += sampleStepMin * 60_000) {
      // Check resource shift window
      if (t < res.shiftStartMs || t >= res.shiftEndMs) continue;
      if (
        res.breakStartMs != null &&
        res.breakEndMs != null &&
        t >= res.breakStartMs &&
        t < res.breakEndMs
      ) {
        continue;
      }

      // Check recorded active busy task overlapping t
      const isBusy = mySteps.some((s) => {
        if (!s.startedAt) return false;
        const start = s.startedAt.getTime();
        const finish = s.completedAt?.getTime() ?? endMs;
        return t >= start && t < finish;
      });
      if (isBusy) {
        busyMinutes += sampleStepMin;
        continue;
      }

      // Check recorded delay/outage overlapping t (or active current status)
      const isDown =
        disruptions.some((d) => t >= d.fromMs && t < d.untilMs) ||
        ((res.status === "DOWN" || res.status === "DELAYED") &&
          t >= endMs - sampleStepMin * 60_000);
      if (isDown) {
        downOrDelayedMinutes += sampleStepMin;
        continue;
      }

      // Inspect waiting demand at instant t
      const activeAtT = snapshot.engineTasks.filter((task) => {
        const checkedIn = task.checkedInAtMs;
        if (checkedIn == null || checkedIn > t) return false;
        const done = task.startedAtMs ?? task.completedAtMs;
        if (done != null && done <= t) return false;
        return task.status !== "CANCELLED" && task.status !== "SKIPPED";
      });

      if (activeAtT.length === 0) {
        noDemandMinutes += sampleStepMin;
        continue;
      }

      const compatibleAtT = activeAtT.filter(
        (task) =>
          task.requiredCategory === res.category &&
          res.capabilityTestTypeIds.includes(task.testTypeId),
      );
      if (compatibleAtT.length === 0) {
        capabilityMismatchMinutes += sampleStepMin;
        continue;
      }

      const hasEligible = compatibleAtT.some(
        (task) =>
          task.status === "READY" ||
          task.status === "WAITING" ||
          (task.eligibleSinceMs != null && task.eligibleSinceMs <= t),
      );
      const hasDepBlocked = compatibleAtT.some((task) => task.status === "BLOCKED");
      const hasPatientBusy = compatibleAtT.some(
        (task) => task.status === "NO_SHOW" || task.status === "CALLED",
      );

      if (hasEligible) {
        avoidableIdleMinutes += sampleStepMin;
      } else if (hasDepBlocked) {
        dependencyBlockedMinutes += sampleStepMin;
      } else if (hasPatientBusy) {
        patientUnavailableMinutes += sampleStepMin;
      } else {
        noDemandMinutes += sampleStepMin;
      }
    }

    const scheduledMin =
      busyMinutes +
      avoidableIdleMinutes +
      capabilityMismatchMinutes +
      dependencyBlockedMinutes +
      patientUnavailableMinutes +
      noDemandMinutes;
    const utilizationPercent =
      scheduledMin > 0
        ? Math.min(100, Math.round((busyMinutes / scheduledMin) * 1000) / 10)
        : 0;

    totalAvoidableIdleMinutes += avoidableIdleMinutes;
    breakdowns.push({
      resourceId: res.id,
      resourceCode: res.code,
      resourceName: res.name,
      category: res.category,
      busyMinutes,
      avoidableIdleMinutes,
      capabilityMismatchMinutes,
      dependencyBlockedMinutes,
      patientUnavailableMinutes,
      downOrDelayedMinutes,
      noDemandMinutes,
      utilizationPercent,
    });
  }

  // Per-test duration & wait metrics from stored records
  const testTypes = await db.testType.findMany({ orderBy: { code: "asc" } });
  const serviceMetrics = testTypes.map((tt) => {
    const stepsOfType = snapshot.rawSteps.filter((s) => s.testTypeId === tt.id);
    const actualDurations = stepsOfType
      .filter((s) => s.status === StepStatus.COMPLETED && s.actualDurationMinutes != null)
      .map((s) => s.actualDurationMinutes!);
    const waitingNow = stepsOfType.filter(
      (s) => s.status === StepStatus.READY || s.status === StepStatus.WAITING,
    );
    const waits = waitingNow
      .map((s) =>
        s.eligibleSince
          ? Math.max(0, (context.operationalNow.getTime() - s.eligibleSince.getTime()) / 60_000)
          : 0,
      )
      .sort((a, b) => a - b);

    const mean = (arr: number[]) =>
      arr.length > 0 ? Math.round((arr.reduce((x, y) => x + y, 0) / arr.length) * 10) / 10 : 0;

    return {
      code: tt.code,
      name: tt.name,
      expectedDurationMinutes: tt.expectedDurationMinutes,
      completedCount: actualDurations.length,
      meanActualDurationMinutes: actualDurations.length > 0 ? mean(actualDurations) : null,
      waitingCount: waitingNow.length,
      meanWaitMinutes: waits.length > 0 ? mean(waits) : 0,
      maxWaitMinutes: waits.length > 0 ? Math.round(waits[waits.length - 1]! * 10) / 10 : 0,
    };
  });

  // Rule-based suggestions derived strictly from computed breakdowns & live statuses
  const suggestions: string[] = [];
  const topAvoidable = [...breakdowns]
    .sort((a, b) => b.avoidableIdleMinutes - a.avoidableIdleMinutes)
    .find((b) => b.avoidableIdleMinutes > 0);
  if (topAvoidable) {
    suggestions.push(
      `${topAvoidable.resourceName} (${topAvoidable.resourceCode}) had ${topAvoidable.avoidableIdleMinutes} avoidable idle min while compatible tasks waited — consider approving "Call Next" immediately.`,
    );
  }
  const downRes = snapshot.engineResources.filter(
    (r) => r.status === "DOWN" || r.status === "DELAYED",
  );
  for (const r of downRes) {
    suggestions.push(
      `${r.name} (${r.code}) is currently ${r.status}. Review impacted tasks and approve compatible rerouting where available.`,
    );
  }
  const depBlockedTotal = snapshot.engineTasks.filter((t) => t.status === "BLOCKED" && t.visitStatus === "CHECKED_IN").length;
  if (depBlockedTotal > 0) {
    suggestions.push(
      `${depBlockedTotal} checked-in step(s) are blocked on prerequisite tests — accelerating lab/imaging stations unlocks downstream doctor consultations.`,
    );
  }

  return {
    clock: {
      mode: context.mode,
      dayKey: context.dayKey,
      operationalNow: context.operationalNow.toISOString(),
    },
    windowStart: new Date(dayStartMs).toISOString(),
    windowEnd: new Date(endMs).toISOString(),
    headline: `${totalAvoidableIdleMinutes} resource-minutes were idle while compatible patients waited.`,
    totalAvoidableIdleMinutes,
    breakdowns,
    serviceMetrics,
    suggestions,
    dataBasis:
      "Computed from stored PostgreSQL step timestamps, resource shifts, and recorded EventLog disruption intervals (5-minute sampling grid).",
  };
}
