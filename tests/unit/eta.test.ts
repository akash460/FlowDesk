import { describe, expect, it } from "vitest";
import {
  calculateEtaRange,
  DEFAULT_SCHEDULING_POLICY,
  type DurationStatsMap,
  type EngineResource,
  type EngineTask,
} from "@/lib/engine";
import { makeIstInstant } from "@/lib/clock";

const MIN = 60_000;
const BASE_MS = makeIstInstant("2026-12-20", 8, 0).getTime();
const atMin = (m: number): number => BASE_MS + m * MIN;

function makeStation(id: string, overrides: Partial<EngineResource> = {}): EngineResource {
  return {
    id,
    code: id.toUpperCase(),
    name: id,
    category: "STATION",
    roomLabel: `Room ${id}`,
    capabilityTestTypeIds: ["test-a"],
    status: "AVAILABLE",
    shiftStartMs: atMin(0),
    shiftEndMs: atMin(720),
    unavailableUntilMs: null,
    activeTaskId: null,
    activeTaskStartedAtMs: null,
    activeTaskTestTypeId: null,
    reservedByCalledTaskId: null,
    ...overrides,
  };
}

function makeTask(id: string, overrides: Partial<EngineTask> = {}): EngineTask {
  return {
    id,
    visitId: `v-${id}`,
    patientId: `p-${id}`,
    patientPublicCode: `PT-${id}`,
    visitPublicRef: `V-${id}`,
    visitType: "WALK_IN",
    visitStatus: "CHECKED_IN",
    patientPresent: true,
    testTypeId: "test-a",
    testTypeCode: "TESTA",
    testTypeName: "Test A",
    requiredCategory: "STATION",
    expectedDurationMinutes: 10,
    status: "READY",
    urgent: false,
    retainedCreditMinutes: 0,
    displacementCreditMinutes: 0,
    requeueCount: 0,
    dependencyStepIds: [],
    completedDependencyStepIds: [],
    ...overrides,
  };
}

const SUFFICIENT_STATS_10: DurationStatsMap = {
  "test-a": [10, 10, 10, 10],
};

const SUFFICIENT_STATS_15: DurationStatsMap = {
  "test-a": [15, 15, 15],
};

describe("Deterministic ETA Range E1–E11 & Property Tests (PRD 8.3 & 8.4)", () => {
  it("E1: compatible station idle, nobody ahead, duration 10 -> 0–5", () => {
    const res = calculateEtaRange(
      makeTask("target"),
      [],
      [makeStation("s1")],
      SUFFICIENT_STATS_10,
      atMin(0),
      DEFAULT_SCHEDULING_POLICY,
    );
    expect(res.unavailable).toBe(false);
    if (!res.unavailable) {
      expect(res.lowerMinutes).toBe(0);
      expect(res.upperMinutes).toBe(5);
      expect(res.displayText).toBe("Next up (0–5 min)");
    }
  });

  it("E2: station busy; active started 5m ago with duration 15 (remaining 10) -> 5–15", () => {
    const res = calculateEtaRange(
      makeTask("target", { expectedDurationMinutes: 15 }),
      [],
      [
        makeStation("s1", {
          status: "BUSY",
          activeTaskId: "active-1",
          activeTaskTestTypeId: "test-a",
          activeTaskStartedAtMs: atMin(0),
        }),
      ],
      SUFFICIENT_STATS_15,
      atMin(5),
      DEFAULT_SCHEDULING_POLICY,
    );
    expect(res.unavailable).toBe(false);
    if (!res.unavailable) {
      expect(res.lowerMinutes).toBe(5);
      expect(res.upperMinutes).toBe(15);
    }
  });

  it("E3: one idle station, 3 tasks ahead of 10m -> expected 30, buffer 7.5 -> 20–40", () => {
    const res = calculateEtaRange(
      makeTask("target"),
      [makeTask("a1"), makeTask("a2"), makeTask("a3")],
      [makeStation("s1")],
      SUFFICIENT_STATS_10,
      atMin(0),
      DEFAULT_SCHEDULING_POLICY,
    );
    expect(res.unavailable).toBe(false);
    if (!res.unavailable) {
      expect(res.expectedWaitMinutes).toBe(30);
      expect(res.bufferMinutes).toBe(7.5);
      expect(res.lowerMinutes).toBe(20);
      expect(res.upperMinutes).toBe(40);
      expect(res.limitedHistory).toBe(false);
    }
  });

  it("E4: two idle stations, 3 tasks ahead of 10m -> target start 10 -> 5–15", () => {
    const res = calculateEtaRange(
      makeTask("target"),
      [makeTask("a1"), makeTask("a2"), makeTask("a3")],
      [makeStation("s1"), makeStation("s2")],
      SUFFICIENT_STATS_10,
      atMin(0),
      DEFAULT_SCHEDULING_POLICY,
    );
    expect(res.unavailable).toBe(false);
    if (!res.unavailable) {
      expect(res.expectedWaitMinutes).toBe(10);
      expect(res.lowerMinutes).toBe(5);
      expect(res.upperMinutes).toBe(15);
    }
  });

  it("E5: overrun; active started 40m ago, configured 15 -> min remaining 5 -> 0–10", () => {
    const res = calculateEtaRange(
      makeTask("target", { expectedDurationMinutes: 15 }),
      [],
      [
        makeStation("s1", {
          status: "BUSY",
          activeTaskId: "active-1",
          activeTaskTestTypeId: "test-a",
          activeTaskStartedAtMs: atMin(0),
        }),
      ],
      {},
      atMin(40),
      DEFAULT_SCHEDULING_POLICY,
    );
    expect(res.unavailable).toBe(false);
    if (!res.unavailable) {
      expect(res.expectedWaitMinutes).toBe(5);
      expect(res.lowerMinutes).toBe(0);
      expect(res.upperMinutes).toBe(10);
    }
  });

  it("E6: only 2 historical samples, expected wait 30 -> limited-history buffer 12 -> 15–45", () => {
    const res = calculateEtaRange(
      makeTask("target", { expectedDurationMinutes: 10 }),
      [makeTask("a1"), makeTask("a2"), makeTask("a3")],
      [makeStation("s1")],
      { "test-a": [10, 10] },
      atMin(0),
      DEFAULT_SCHEDULING_POLICY,
    );
    expect(res.unavailable).toBe(false);
    if (!res.unavailable) {
      expect(res.limitedHistory).toBe(true);
      expect(res.expectedWaitMinutes).toBe(30);
      expect(res.bufferMinutes).toBe(12);
      expect(res.lowerMinutes).toBe(15);
      expect(res.upperMinutes).toBe(45);
    }
  });

  it("E7: station unavailable until 60m from now, no alternative -> 45–75", () => {
    const res = calculateEtaRange(
      makeTask("target"),
      [],
      [makeStation("s1", { status: "DOWN", unavailableUntilMs: atMin(60) })],
      SUFFICIENT_STATS_10,
      atMin(0),
      DEFAULT_SCHEDULING_POLICY,
    );
    expect(res.unavailable).toBe(false);
    if (!res.unavailable) {
      expect(res.lowerMinutes).toBe(45);
      expect(res.upperMinutes).toBe(75);
    }
  });

  it("E8: all compatible stations down with unknown recovery -> RESOURCE_UNAVAILABLE", () => {
    const res = calculateEtaRange(
      makeTask("target"),
      [],
      [makeStation("s1", { status: "DOWN", unavailableUntilMs: null })],
      SUFFICIENT_STATS_10,
      atMin(0),
      DEFAULT_SCHEDULING_POLICY,
    );
    expect(res.unavailable).toBe(true);
    if (res.unavailable) {
      expect(res.reason).toBe("RESOURCE_UNAVAILABLE");
    }
  });

  it("E9: consultation predecessor finishes in 20m, doctor free now -> 15–25", () => {
    const predTask = makeTask("pred-usg", {
      testTypeId: "test-usg",
      expectedDurationMinutes: 20,
      status: "IN_PROGRESS",
      startedAtMs: atMin(0),
    });
    const consultTask = makeTask("consult", {
      testTypeId: "test-consult",
      requiredCategory: "DOCTOR",
      expectedDurationMinutes: 15,
      dependencyStepIds: ["pred-usg"],
    });
    const doctor = makeStation("doc-1", {
      category: "DOCTOR",
      capabilityTestTypeIds: ["test-consult"],
    });
    const usgStation = makeStation("usg-1", {
      capabilityTestTypeIds: ["test-usg"],
      status: "BUSY",
      activeTaskId: "pred-usg",
      activeTaskTestTypeId: "test-usg",
      activeTaskStartedAtMs: atMin(0),
    });

    const res = calculateEtaRange(
      consultTask,
      [],
      [doctor, usgStation],
      { "test-usg": [20, 20, 20], "test-consult": [15, 15, 15] },
      atMin(0),
      DEFAULT_SCHEDULING_POLICY,
      { predecessorTasks: [predTask] },
    );
    expect(res.unavailable).toBe(false);
    if (!res.unavailable) {
      expect(res.expectedWaitMinutes).toBe(20);
      expect(res.lowerMinutes).toBe(15);
      expect(res.upperMinutes).toBe(25);
    }
  });

  it("E10: predecessor ETA unavailable -> DEPENDENCY_ETA_UNAVAILABLE", () => {
    const predTask = makeTask("pred-xray", {
      testTypeId: "test-xray",
      expectedDurationMinutes: 15,
      status: "READY",
    });
    const consultTask = makeTask("consult", {
      testTypeId: "test-consult",
      requiredCategory: "DOCTOR",
      dependencyStepIds: ["pred-xray"],
    });
    const doctor = makeStation("doc-1", {
      category: "DOCTOR",
      capabilityTestTypeIds: ["test-consult"],
    });
    const xrayDown = makeStation("xray-1", {
      capabilityTestTypeIds: ["test-xray"],
      status: "DOWN",
      unavailableUntilMs: null,
    });

    const res = calculateEtaRange(
      consultTask,
      [],
      [doctor, xrayDown],
      {},
      atMin(0),
      DEFAULT_SCHEDULING_POLICY,
      { predecessorTasks: [predTask] },
    );
    expect(res.unavailable).toBe(true);
    if (res.unavailable) {
      expect(res.reason).toBe("DEPENDENCY_ETA_UNAVAILABLE");
    }
  });

  it("E11: doctor delayed 45m with known return time, nobody ahead -> 30–60", () => {
    const doctor = makeStation("doc-1", {
      category: "DOCTOR",
      capabilityTestTypeIds: ["test-consult"],
      status: "DELAYED",
      unavailableUntilMs: atMin(45),
    });
    const res = calculateEtaRange(
      makeTask("consult", {
        testTypeId: "test-consult",
        requiredCategory: "DOCTOR",
        expectedDurationMinutes: 15,
      }),
      [],
      [doctor],
      { "test-consult": [15, 15, 15] },
      atMin(0),
      DEFAULT_SCHEDULING_POLICY,
    );
    expect(res.unavailable).toBe(false);
    if (!res.unavailable) {
      expect(res.lowerMinutes).toBe(30);
      expect(res.upperMinutes).toBe(60);
    }
  });

  it("satisfies ETA property tests: deterministic, ordered bounds, monotonic with added work, range text", () => {
    const stations = [makeStation("s1"), makeStation("s2")];
    const target = makeTask("target");
    const aheadBase = [makeTask("a1"), makeTask("a2")];

    const first = calculateEtaRange(target, aheadBase, stations, SUFFICIENT_STATS_10, atMin(0), DEFAULT_SCHEDULING_POLICY);
    const second = calculateEtaRange(target, aheadBase, stations, SUFFICIENT_STATS_10, atMin(0), DEFAULT_SCHEDULING_POLICY);
    expect(first).toEqual(second);

    const withMore = calculateEtaRange(
      target,
      [...aheadBase, makeTask("a3"), makeTask("a4")],
      stations,
      SUFFICIENT_STATS_10,
      atMin(0),
      DEFAULT_SCHEDULING_POLICY,
    );
    expect(first.unavailable).toBe(false);
    expect(withMore.unavailable).toBe(false);
    if (!first.unavailable && !withMore.unavailable) {
      expect(first.lowerMinutes).toBeGreaterThanOrEqual(0);
      expect(first.lowerMinutes).toBeLessThanOrEqual(first.upperMinutes);
      expect(withMore.lowerMinutes).toBeGreaterThanOrEqual(first.lowerMinutes);
      expect(withMore.upperMinutes).toBeGreaterThanOrEqual(first.upperMinutes);
      expect(first.displayText).toMatch(/–/);
    }
  });
});
