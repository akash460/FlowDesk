import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  canApplyEarlyFit,
  computeNextDisplacementCredit,
  computeNoShowRetainedCredit,
  DEFAULT_SCHEDULING_POLICY,
  mergePolicyOverrides,
  pickNext,
  recommendPatientOrder,
  reconcileState,
  type EngineResource,
  type EngineTask,
} from "@/lib/engine";
import { makeIstInstant } from "@/lib/clock";

const MIN = 60_000;
const BASE_MS = makeIstInstant("2026-12-20", 8, 0).getTime();
const atMin = (offsetMin: number): number => BASE_MS + offsetMin * MIN;

function makeResource(overrides: Partial<EngineResource> = {}): EngineResource {
  return {
    id: "res-lab-1",
    code: "STN-LAB-1",
    name: "Lab Bay 1",
    category: "STATION",
    roomLabel: "Lab Wing, Bay 1",
    capabilityTestTypeIds: ["test-cbc", "test-glu"],
    status: "AVAILABLE",
    shiftStartMs: atMin(0),
    shiftEndMs: atMin(720),
    breakStartMs: null,
    breakEndMs: null,
    unavailableUntilMs: null,
    unavailableReason: null,
    activeTaskId: null,
    activeTaskTestTypeId: null,
    activeTaskStartedAtMs: null,
    reservedByCalledTaskId: null,
    version: 1,
    ...overrides,
  };
}

function makeTask(overrides: Partial<EngineTask> = {}): EngineTask {
  return {
    id: "task-1",
    visitId: "visit-1",
    patientId: "pat-1",
    patientPublicCode: "PT-AAA111",
    visitPublicRef: "V-AAA111",
    visitType: "WALK_IN",
    visitStatus: "CHECKED_IN",
    patientPresent: true,
    testTypeId: "test-cbc",
    testTypeCode: "CBC",
    testTypeName: "Complete Blood Count",
    requiredCategory: "STATION",
    expectedDurationMinutes: 10,
    status: "READY",
    urgent: false,
    appointmentAtMs: null,
    arrivedAtMs: atMin(0),
    checkedInAtMs: atMin(0),
    eligibleSinceMs: atMin(0),
    retainedCreditMinutes: 0,
    displacementCreditMinutes: 0,
    requeueCount: 0,
    dependencyStepIds: [],
    completedDependencyStepIds: [],
    ...overrides,
  };
}

describe("Pure Scheduling Engine (PRD 6 & 16.1)", () => {
  it("1. recommends authorised urgent task first among eligible compatible tasks", () => {
    const res = makeResource();
    const walkInLong = makeTask({
      id: "task-walkin",
      patientId: "pat-w",
      patientPublicCode: "PT-WAIT40",
      eligibleSinceMs: atMin(0),
      checkedInAtMs: atMin(0),
    });
    const urgentNew = makeTask({
      id: "task-urgent",
      patientId: "pat-u",
      patientPublicCode: "PT-URGENT",
      urgent: true,
      urgentReason: "Staff clinical urgency flag",
      eligibleSinceMs: atMin(40),
      checkedInAtMs: atMin(40),
    });

    const decision = pickNext(res, [walkInLong, urgentNew], atMin(45), DEFAULT_SCHEDULING_POLICY);
    expect(decision.selected?.taskId).toBe("task-urgent");
    expect(decision.selected?.tier).toBe(0);
    expect(decision.selected?.reasonCodes).toContain("URGENT_STAFF_DESIGNATED");
    expect(decision.explanation.runnerUpComparison).toContain("PT-URGENT");
  });

  it("2. never assigns a blocked or incompatible urgent task", () => {
    const labRes = makeResource({ capabilityTestTypeIds: ["test-cbc"] });
    const incompatibleUrgent = makeTask({
      id: "task-usg-urgent",
      testTypeId: "test-usg",
      testTypeCode: "USG",
      urgent: true,
    });
    const blockedUrgent = makeTask({
      id: "task-blocked-urgent",
      testTypeId: "test-cbc",
      urgent: true,
      dependencyStepIds: ["pred-1"],
      completedDependencyStepIds: [],
    });
    const normalReady = makeTask({
      id: "task-normal",
      patientId: "pat-n",
      testTypeId: "test-cbc",
    });

    const decision = pickNext(
      labRes,
      [incompatibleUrgent, blockedUrgent, normalReady],
      atMin(10),
      DEFAULT_SCHEDULING_POLICY,
    );
    expect(decision.selected?.taskId).toBe("task-normal");
    expect(decision.ineligibleCounts.RESOURCE_INCOMPATIBLE).toBe(1);
    expect(decision.ineligibleCounts.DEPENDENCY_PENDING).toBe(1);
  });

  it("4. applies appointment bonus inside service window", () => {
    const res = makeResource();
    const walkIn = makeTask({
      id: "task-w",
      patientId: "pat-w",
      visitType: "WALK_IN",
      eligibleSinceMs: atMin(0),
      checkedInAtMs: atMin(0),
    });
    // Checked in at 08:15 for 08:15 appointment -> wait=15 + bonus=20 = 35 vs walk-in wait=30
    const appt = makeTask({
      id: "task-a",
      patientId: "pat-a",
      visitType: "APPOINTMENT",
      appointmentAtMs: atMin(15),
      eligibleSinceMs: atMin(15),
      checkedInAtMs: atMin(15),
    });

    const decision = pickNext(res, [walkIn, appt], atMin(30), DEFAULT_SCHEDULING_POLICY);
    expect(decision.selected?.taskId).toBe("task-a");
    expect(decision.selected?.score.appointmentBonusMinutes).toBe(20);
    expect(decision.selected?.score.totalScoreMinutes).toBe(35);
    expect(decision.rankedCandidates[1]?.score.totalScoreMinutes).toBe(30);
  });

  it("5. excludes far-too-early appointments and supports controlled early-fit only when idle", () => {
    const res = makeResource();
    // 10:00 appointment arrives at 08:15 (105 min early, outside 15m early window)
    const earlyTask = makeTask({
      id: "task-early",
      visitType: "APPOINTMENT",
      appointmentAtMs: atMin(120),
      checkedInAtMs: atMin(15),
      eligibleSinceMs: atMin(15),
    });

    const blockedEarly = pickNext(res, [earlyTask], atMin(15), DEFAULT_SCHEDULING_POLICY);
    expect(blockedEarly.selected).toBeNull();
    expect(blockedEarly.noEligibleReasons).toContain("APPOINTMENT_TOO_EARLY");

    // Idle resource with no other eligible work allows early-fit
    expect(
      canApplyEarlyFit(res, earlyTask, [earlyTask], atMin(15), DEFAULT_SCHEDULING_POLICY).allowed,
    ).toBe(true);

    // When another eligible task exists, early-fit is forbidden
    const waiting = makeTask({ id: "task-wait", patientId: "pat-2" });
    expect(
      canApplyEarlyFit(
        res,
        earlyTask,
        [earlyTask, waiting],
        atMin(15),
        DEFAULT_SCHEDULING_POLICY,
      ).allowed,
    ).toBe(false);
  });

  it("6. treats appointments >15 minutes late as walk-ins from actual check-in", () => {
    const res = makeResource();
    // 08:00 slot, arrives at 08:45 (45 min late -> past 15m grace!)
    const lateAppt = makeTask({
      id: "task-late",
      patientId: "pat-late",
      visitType: "APPOINTMENT",
      appointmentAtMs: atMin(0),
      checkedInAtMs: atMin(45),
      eligibleSinceMs: atMin(45),
    });
    const walkInAt30 = makeTask({
      id: "task-w30",
      patientId: "pat-w30",
      visitType: "WALK_IN",
      checkedInAtMs: atMin(30),
      eligibleSinceMs: atMin(30),
    });

    const decision = pickNext(
      res,
      [lateAppt, walkInAt30],
      atMin(50),
      DEFAULT_SCHEDULING_POLICY,
    );
    expect(decision.selected?.taskId).toBe("task-w30");
    const lateRanked = decision.rankedCandidates.find((c) => c.taskId === "task-late")!;
    expect(lateRanked.score.isLateAppointment).toBe(true);
    expect(lateRanked.score.appointmentBonusMinutes).toBe(0);
    expect(lateRanked.score.baseEligibleWaitMinutes).toBe(5);
    expect(lateRanked.reasonCodes).toContain("APPOINTMENT_CONVERTED_LATE");
  });

  it("7 & 8. flags aged walk-in at 45m and promotes 90m waiter to Tier 1 above new appointments", () => {
    const res = makeResource();
    const walkIn50 = makeTask({
      id: "task-w50",
      patientId: "pat-w50",
      visitType: "WALK_IN",
      eligibleSinceMs: atMin(0),
      checkedInAtMs: atMin(0),
    });
    const apptNew = makeTask({
      id: "task-appt-new",
      patientId: "pat-an",
      visitType: "APPOINTMENT",
      appointmentAtMs: atMin(50),
      eligibleSinceMs: atMin(45),
      checkedInAtMs: atMin(45),
    });

    const at50 = pickNext(res, [walkIn50, apptNew], atMin(50), DEFAULT_SCHEDULING_POLICY);
    expect(at50.selected?.taskId).toBe("task-w50"); // 50 vs 5+20=25
    expect(at50.selected?.score.agingFlag).toBe(true);

    // 90m waiter moves to Tier 1, beating an appointment even with bonus=20 (e.g., 75 + 20 = 95!)
    const walkIn90 = makeTask({
      id: "task-w90",
      patientId: "pat-w90",
      visitType: "WALK_IN",
      eligibleSinceMs: atMin(0),
      checkedInAtMs: atMin(0),
    });
    const appt75 = makeTask({
      id: "task-appt-75",
      patientId: "pat-a75",
      visitType: "APPOINTMENT",
      appointmentAtMs: atMin(20),
      eligibleSinceMs: atMin(15),
      checkedInAtMs: atMin(15),
    });
    const at90 = pickNext(res, [walkIn90, appt75], atMin(90), DEFAULT_SCHEDULING_POLICY);
    expect(at90.selected?.taskId).toBe("task-w90");
    expect(at90.selected?.tier).toBe(1);
    expect(at90.selected?.reasonCodes).toContain("PROLONGED_WAIT_ESCALATED");
  });

  it("9 & 10. blocks task with incomplete dependency and unlocks once complete", () => {
    const res = makeResource({ category: "DOCTOR", capabilityTestTypeIds: ["test-consult"] });
    const consultBlocked = makeTask({
      id: "task-consult",
      testTypeId: "test-consult",
      testTypeCode: "CONSULT",
      requiredCategory: "DOCTOR",
      status: "READY",
      dependencyStepIds: ["s1", "s2"],
      completedDependencyStepIds: ["s1"],
    });
    expect(
      pickNext(res, [consultBlocked], atMin(10), DEFAULT_SCHEDULING_POLICY).selected,
    ).toBeNull();

    const consultReady = makeTask({
      ...consultBlocked,
      completedDependencyStepIds: ["s1", "s2"],
    });
    expect(
      pickNext(res, [consultReady], atMin(10), DEFAULT_SCHEDULING_POLICY).selected?.taskId,
    ).toBe("task-consult");
  });

  it("11, 12, 13. never selects incompatible, down, delayed, busy, or off-shift resources", () => {
    const task = makeTask();
    const downRes = makeResource({ status: "DOWN", unavailableUntilMs: atMin(60) });
    const delayedRes = makeResource({
      category: "DOCTOR",
      capabilityTestTypeIds: ["test-consult"],
      status: "DELAYED",
      unavailableUntilMs: atMin(45),
    });
    const offShiftRes = makeResource({ shiftStartMs: atMin(240), shiftEndMs: atMin(720) });
    const reservedRes = makeResource({ reservedByCalledTaskId: "other-called" });
    const busyRes = makeResource({ status: "BUSY", activeTaskId: "other-active" });

    expect(pickNext(downRes, [task], atMin(10), DEFAULT_SCHEDULING_POLICY).noEligibleReasons).toContain("RESOURCE_DOWN");
    expect(pickNext(delayedRes, [makeTask({ testTypeId: "test-consult", requiredCategory: "DOCTOR" })], atMin(10), DEFAULT_SCHEDULING_POLICY).noEligibleReasons).toContain("RESOURCE_DELAYED");
    expect(pickNext(offShiftRes, [task], atMin(10), DEFAULT_SCHEDULING_POLICY).noEligibleReasons).toContain("RESOURCE_OFF_SHIFT");
    expect(pickNext(reservedRes, [task], atMin(10), DEFAULT_SCHEDULING_POLICY).noEligibleReasons).toContain("RESOURCE_RESERVED_CALLED");
    expect(pickNext(busyRes, [task], atMin(10), DEFAULT_SCHEDULING_POLICY).noEligibleReasons).toContain("RESOURCE_BUSY");

    // Reserved resource explanation stays focused on the resource state without noisy task counts
    const reservedExplain = pickNext(
      makeResource({ status: "BUSY", reservedByCalledTaskId: "called-1" }),
      [task],
      atMin(10),
      DEFAULT_SCHEDULING_POLICY,
    ).explanation;
    expect(reservedExplain.summary).toContain("reserved for a called patient");
    expect(reservedExplain.factorLines.join(" ")).not.toContain("task(s)");
  });

  it("14, 15, 25, 33. no-show hold follows operational time, expires exactly at hold, and reconcile is idempotent", () => {
    const res = makeResource({
      status: "BUSY",
      reservedByCalledTaskId: "task-called",
    });
    const calledTask = makeTask({
      id: "task-called",
      status: "CALLED",
      assignedResourceId: res.id,
      calledAtMs: atMin(10),
      noShowHoldExpiresAtMs: atMin(20),
    });

    // At 19 min (9 min after call): NOT expired
    const before = reconcileState([calledTask], [res], atMin(19), DEFAULT_SCHEDULING_POLICY);
    expect(before.transitions).toHaveLength(0);
    expect(before.updatedTasks[0]?.status).toBe("CALLED");
    expect(before.updatedResources[0]?.reservedByCalledTaskId).toBe("task-called");

    // At 20 min (exact 10 min hold): expired + resource released atomically
    const atExpiry = reconcileState([calledTask], [res], atMin(20), DEFAULT_SCHEDULING_POLICY);
    expect(atExpiry.transitions).toHaveLength(1);
    expect(atExpiry.transitions[0]?.kind).toBe("NO_SHOW_EXPIRED");
    expect(atExpiry.updatedTasks[0]?.status).toBe("NO_SHOW");
    expect(atExpiry.updatedResources[0]?.reservedByCalledTaskId).toBeNull();
    expect(atExpiry.updatedResources[0]?.status).toBe("AVAILABLE");

    // Running reconcile again at the exact same operational time produces ZERO changes (idempotent!)
    const secondRun = reconcileState(
      atExpiry.updatedTasks,
      atExpiry.updatedResources,
      atMin(20),
      DEFAULT_SCHEDULING_POLICY,
    );
    expect(secondRun.transitions).toHaveLength(0);
  });

  it("16 & 17. caps returning no-show retained credit and urgent displacement credit", () => {
    expect(computeNoShowRetainedCredit(20, DEFAULT_SCHEDULING_POLICY)).toBe(10);
    expect(computeNoShowRetainedCredit(120, DEFAULT_SCHEDULING_POLICY)).toBe(30); // capped

    expect(computeNextDisplacementCredit(0, DEFAULT_SCHEDULING_POLICY)).toBe(5);
    expect(computeNextDisplacementCredit(10, DEFAULT_SCHEDULING_POLICY)).toBe(15);
    expect(computeNextDisplacementCredit(15, DEFAULT_SCHEDULING_POLICY)).toBe(15); // capped

    const res = makeResource();
    const requeued = makeTask({
      id: "task-req",
      patientId: "pat-req",
      lastRequeuedAtMs: atMin(40),
      retainedCreditMinutes: 99, // engine clamps to policy cap 30
      displacementCreditMinutes: 99, // engine clamps to policy cap 15
    });
    const decision = pickNext(res, [requeued], atMin(45), DEFAULT_SCHEDULING_POLICY);
    expect(decision.selected?.score.retainedCreditMinutes).toBe(30);
    expect(decision.selected?.score.displacementCreditMinutes).toBe(15);
    expect(decision.selected?.score.effectiveWaitMinutes).toBe(50); // 5 + 30 + 15
  });

  it("18. keeps resource occupied during an overrun", () => {
    const overrunRes = makeResource({
      status: "BUSY",
      activeTaskId: "task-active",
      activeTaskStartedAtMs: atMin(0),
      activeTaskTestTypeId: "test-cbc",
    });
    const waiting = makeTask({ id: "task-wait" });
    const decision = pickNext(overrunRes, [waiting], atMin(40), DEFAULT_SCHEDULING_POLICY);
    expect(decision.selected).toBeNull();
    expect(decision.noEligibleReasons).toContain("RESOURCE_BUSY");
  });

  it("19 & 20. tie-breaking is deterministic and empty queues return clear reason categories", () => {
    const res = makeResource();
    const tA = makeTask({ id: "task-a", patientId: "p1", checkedInAtMs: atMin(0), eligibleSinceMs: atMin(0) });
    const tB = makeTask({ id: "task-b", patientId: "p2", checkedInAtMs: atMin(0), eligibleSinceMs: atMin(0) });

    const r1 = pickNext(res, [tB, tA], atMin(10), DEFAULT_SCHEDULING_POLICY);
    const r2 = pickNext(res, [tA, tB], atMin(10), DEFAULT_SCHEDULING_POLICY);
    expect(r1.selected?.taskId).toBe("task-a");
    expect(r2.selected?.taskId).toBe("task-a");
    expect(r1.selected?.reasonCodes).toContain("TIE_STABLE_ID");

    const empty = pickNext(res, [], atMin(10), DEFAULT_SCHEDULING_POLICY);
    expect(empty.selected).toBeNull();
    expect(empty.explanation.headline).toContain("No eligible patient");
  });

  it("22 & 23. enforces patient exclusivity across simultaneous eligible tasks", () => {
    const lab = makeResource({ id: "lab", capabilityTestTypeIds: ["test-cbc"] });
    const usg = makeResource({ id: "usg", capabilityTestTypeIds: ["test-usg"] });

    const bloodCalled = makeTask({
      id: "t-blood",
      patientId: "same-patient",
      testTypeId: "test-cbc",
      status: "CALLED",
      assignedResourceId: "lab",
    });
    const usgWaiting = makeTask({
      id: "t-usg",
      patientId: "same-patient",
      testTypeId: "test-usg",
      status: "READY",
    });

    const usgDecision = pickNext(usg, [bloodCalled, usgWaiting], atMin(5), DEFAULT_SCHEDULING_POLICY);
    expect(usgDecision.selected).toBeNull();
    expect(usgDecision.noEligibleReasons).toContain("PATIENT_BUSY_ELSEWHERE");

    // Once blood task completes, ultrasound becomes selectable
    const bloodDone = { ...bloodCalled, status: "COMPLETED" as const };
    const afterComplete = pickNext(usg, [bloodDone, usgWaiting], atMin(15), DEFAULT_SCHEDULING_POLICY);
    expect(afterComplete.selected?.taskId).toBe("t-usg");
    expect(lab.id).toBe("lab");
  });

  it("24. smart multi-test routing prefers free/shorter queue then longer expected duration", () => {
    const lab = makeResource({ id: "lab", roomLabel: "Lab 1", capabilityTestTypeIds: ["test-cbc"] });
    const usg = makeResource({ id: "usg", roomLabel: "Imaging 3", capabilityTestTypeIds: ["test-usg"] });
    const doc = makeResource({
      id: "doc",
      category: "DOCTOR",
      roomLabel: "Consult 1",
      capabilityTestTypeIds: ["test-consult"],
    });

    const tBlood = makeTask({
      id: "t1",
      testTypeId: "test-cbc",
      testTypeName: "CBC",
      expectedDurationMinutes: 6,
    });
    const tUsg = makeTask({
      id: "t2",
      testTypeId: "test-usg",
      testTypeName: "Ultrasound",
      expectedDurationMinutes: 15,
    });
    const tConsult = makeTask({
      id: "t3",
      testTypeId: "test-consult",
      testTypeName: "Consultation",
      requiredCategory: "DOCTOR",
      status: "BLOCKED",
      dependencyStepIds: ["t1", "t2"],
      completedDependencyStepIds: [],
    });

    // Both free: Ultrasound wins tie-break (longer duration 15 > 6), Consultation stays blocked
    const bothFree = recommendPatientOrder(
      [tBlood, tUsg, tConsult],
      [lab, usg, doc],
      atMin(0),
      DEFAULT_SCHEDULING_POLICY,
    );
    expect(bothFree[0]?.taskId).toBe("t2");
    expect(bothFree[0]?.status).toBe("RECOMMENDED_NEXT");
    expect(bothFree[0]?.instructionText).toContain("Imaging 3");
    expect(bothFree[2]?.taskId).toBe("t3");
    expect(bothFree[2]?.status).toBe("BLOCKED_DEPENDENCY");

    // If USG has 25m queue ahead and Lab is free, CBC is recommended first
    const labShorter = recommendPatientOrder(
      [tBlood, tUsg, tConsult],
      [lab, usg, doc],
      atMin(0),
      DEFAULT_SCHEDULING_POLICY,
      {},
      { usg: 25, lab: 0 },
    );
    expect(labShorter[0]?.taskId).toBe("t1");
  });

  it("26. changing policy values changes engine ranking behaviour", () => {
    const res = makeResource();
    const walkIn = makeTask({
      id: "task-w",
      patientId: "p-w",
      visitType: "WALK_IN",
      eligibleSinceMs: atMin(0),
      checkedInAtMs: atMin(0),
    });
    const appt = makeTask({
      id: "task-a",
      patientId: "p-a",
      visitType: "APPOINTMENT",
      appointmentAtMs: atMin(25),
      eligibleSinceMs: atMin(20),
      checkedInAtMs: atMin(20),
    });

    // Default bonus 20: walk-in wait 30 beats appt 10 + 20 = 30 via earlier check-in
    const withDefault = pickNext(res, [walkIn, appt], atMin(30), DEFAULT_SCHEDULING_POLICY);
    expect(withDefault.selected?.taskId).toBe("task-w");

    // Policy override bonus 45: appt 10 + 45 = 55 beats walk-in 30
    const customPolicy = mergePolicyOverrides({ appointmentBonusMinutes: 45 });
    const withCustom = pickNext(res, [walkIn, appt], atMin(30), customPolicy);
    expect(withCustom.selected?.taskId).toBe("task-a");
  });

  it("34. verifies pure engine source files contain zero forbidden imports or clock/env calls", () => {
    const engineDir = path.resolve(__dirname, "../../src/lib/engine");
    const files = fs.readdirSync(engineDir).filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThanOrEqual(8);

    const forbidden = [
      /\bDate\.now\s*\(/,
      /\bnew\s+Date\s*\(/,
      /\bprocess\.env\b/,
      /\bwallClockNow\s*\(/,
      /\bMath\.random\s*\(/,
      /from\s+["']@prisma\/client["']/,
      /from\s+["']react["']/,
      /from\s+["']next\//,
      /from\s+["']@clerk\//,
    ];

    for (const file of files) {
      const content = fs.readFileSync(path.join(engineDir, file), "utf8");
      for (const pattern of forbidden) {
        expect(pattern.test(content), `${file} matched ${pattern}`).toBe(false);
      }
    }
  });
});
