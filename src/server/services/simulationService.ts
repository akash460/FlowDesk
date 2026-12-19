import crypto from "node:crypto";
import {
  AssignmentState,
  ClockMode,
  ResourceStatus,
  SimulationPolicy,
  StepStatus,
  VisitStatus,
  VisitType,
} from "@prisma/client";
import type { AuthenticatedStaff } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  DEFAULT_SCHEDULING_POLICY,
  runQueueSimulation,
  type EngineResource,
  type SimulatorFixture,
  type SimulatorTaskInput,
} from "@/lib/engine";
import { makeIstInstant } from "@/lib/clock";
import { ApiError } from "@/lib/security/http";
import { getOperationalContext } from "./clockService";
import { runLazyReconcile } from "./reconcileService";
import { runSeed } from "../../../prisma/seed";
import {
  createSeededRng,
  DEMO_DAY_KEY,
  SEED_STRING,
} from "../../../prisma/seed-data";

function randomDemoCode(prefix: string): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(5);
  let suffix = "";
  for (let i = 0; i < 5; i += 1) {
    suffix += chars[bytes[i]! % chars.length]!;
  }
  return `${prefix}-${suffix}`;
}

export async function advanceSimulatedClock(
  minutes: number,
  actor: AuthenticatedStaff,
) {
  const db = getDb();
  const context = await getOperationalContext(db);
  if (context.mode !== "DEMO") {
    throw new ApiError(
      409,
      "CLOCK_NOT_IN_DEMO_MODE",
      "Simulated clock can only be advanced while in DEMO mode.",
    );
  }

  const nextTime = new Date(context.operationalNow.getTime() + minutes * 60_000);

  await db.$transaction(async (tx) => {
    await tx.simulationState.update({
      where: { key: "default" },
      data: { simulatedAt: nextTime },
    });

    await tx.eventLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        entityType: "SimulationState",
        entityId: "default",
        eventType: "SIMULATED_CLOCK_ADVANCED",
        reason: `Simulated clock advanced by +${minutes} min`,
        metadata: {
          previousOperationalTime: context.operationalNow.toISOString(),
          newOperationalTime: nextTime.toISOString(),
          minutes,
        },
        occurredAt: nextTime,
        simulationRunId: context.activeRunId,
      },
    });
  });

  // Trigger lazy reconciliation at the new simulated operational time
  const reconciled = await runLazyReconcile(db);
  return {
    operationalNow: nextTime.toISOString(),
    transitionsApplied: reconciled.transitionsApplied,
  };
}

export async function resetDemoBaseline(
  snapshot: "day-start" | "midday",
  actor: AuthenticatedStaff,
) {
  const db = getDb();
  await runSeed(snapshot);
  const context = await getOperationalContext(db);

  await db.eventLog.create({
    data: {
      actorId: actor.id,
      actorRole: actor.role,
      entityType: "SimulationState",
      entityId: "default",
      eventType: "DEMO_BASELINE_RESET",
      reason: `Reset demo-tagged records to snapshot: ${snapshot}`,
      metadata: { snapshot },
      occurredAt: context.operationalNow,
      simulationRunId: context.activeRunId,
    },
  });

  return {
    snapshot,
    operationalNow: context.operationalNow.toISOString(),
    activeRunId: context.activeRunId,
  };
}

/**
 * Repeatable Chaos Panel scenario triggers (PRD 3.2 & 15).
 * Every action mutates real demo-tagged PostgreSQL records and writes an EventLog trace.
 */
export async function triggerChaosScenario(
  input: {
    scenario:
      | "BURST_15"
      | "URGENT_INSERT"
      | "DOCTOR_DELAY_45"
      | "STATION_OUTAGE_60"
      | "OVERRUN_15_TO_40"
      | "NO_SHOW_AND_RETURN"
      | "EARLY_ARRIVAL"
      | "LATE_ARRIVAL"
      | "PROLONGED_WAIT_90"
      | "MULTI_TEST_DEMO";
    targetId?: string;
    reason?: string;
  },
  actor: AuthenticatedStaff,
) {
  const db = getDb();
  const context = await getOperationalContext(db);
  if (!context.activeRunId) {
    throw new ApiError(
      409,
      "NO_ACTIVE_DEMO_RUN",
      "No active demo run found. Reset to baseline first.",
    );
  }
  const runId = context.activeRunId;
  const now = context.operationalNow;

  if (input.scenario === "URGENT_INSERT") {
    // Enforce explicit canAssignUrgency permission even inside Chaos Panel!
    if (
      (actor.role !== "DOCTOR" && actor.role !== "MANAGER") ||
      !actor.canAssignUrgency
    ) {
      throw new ApiError(
        403,
        "URGENCY_FORBIDDEN",
        "Marking a patient urgent requires explicit canAssignUrgency=true permission (DOCTOR or MANAGER).",
      );
    }
    if (!input.reason || input.reason.trim().length < 5) {
      throw new ApiError(
        400,
        "URGENCY_REASON_REQUIRED",
        "A mandatory reason is required to designate a patient urgent.",
      );
    }
    const candidate = input.targetId
      ? await db.visitStep.findFirst({
          where: { id: input.targetId, simulationRunId: runId },
        })
      : await db.visitStep.findFirst({
          where: {
            simulationRunId: runId,
            status: StepStatus.READY,
            urgent: false,
          },
          orderBy: { eligibleSince: "desc" },
        });
    if (!candidate) {
      throw new ApiError(404, "NO_CANDIDATE", "No ready non-urgent task found.");
    }
    await db.$transaction(async (tx) => {
      await tx.visitStep.update({
        where: { id: candidate.id },
        data: {
          urgent: true,
          urgentById: actor.id,
          urgentReason: input.reason!,
          urgentAt: now,
          version: { increment: 1 },
        },
      });
      await tx.eventLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          entityType: "VisitStep",
          entityId: candidate.id,
          eventType: "CHAOS_URGENT_INSERT",
          reason: input.reason!,
          occurredAt: now,
          simulationRunId: runId,
        },
      });
    });
    return { scenario: input.scenario, summary: "Marked 1 eligible task urgent (Tier 0)." };
  }

  if (input.scenario === "BURST_15") {
    const testTypes = await db.testType.findMany({
      where: { code: { in: ["CBC", "GLU", "ECG", "USG", "CONSULT"] } },
    });
    const byCode = new Map(testTypes.map((t) => [t.code, t]));
    const codes = ["CBC", "GLU", "ECG", "USG", "CONSULT"];

    await db.$transaction(async (tx) => {
      for (let i = 0; i < 15; i += 1) {
        const pat = await tx.patient.create({
          data: {
            publicCode: randomDemoCode("PTB"),
            displayName: `Burst Demo Patient ${i + 1}`,
            phone: `00000-99${String(i).padStart(3, "0")}`,
            simulationRunId: runId,
          },
        });
        const arrivedAt = new Date(now.getTime() + Math.floor(i / 3) * 60_000);
        const visit = await tx.visit.create({
          data: {
            publicRef: randomDemoCode("VB"),
            patientId: pat.id,
            visitDay: context.dayKey,
            type: VisitType.WALK_IN,
            arrivedAt,
            checkedInAt: arrivedAt,
            status: VisitStatus.CHECKED_IN,
            simulationRunId: runId,
          },
        });
        const code = codes[i % codes.length]!;
        const tt = byCode.get(code)!;
        await tx.visitStep.create({
          data: {
            visitId: visit.id,
            testTypeId: tt.id,
            status: StepStatus.READY,
            eligibleSince: arrivedAt,
            simulationRunId: runId,
          },
        });
      }
      await tx.eventLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          entityType: "SimulationState",
          entityId: "default",
          eventType: "CHAOS_BURST_15",
          reason: "Added 15 walk-in arrivals inside 5-minute window",
          metadata: { count: 15 },
          occurredAt: now,
          simulationRunId: runId,
        },
      });
    });
    return { scenario: input.scenario, summary: "Added 15 walk-in visits and queued tasks." };
  }

  if (input.scenario === "DOCTOR_DELAY_45") {
    const doc = input.targetId
      ? await db.resource.findUnique({ where: { id: input.targetId } })
      : await db.resource.findFirst({ where: { code: "DOC-03" } });
    if (!doc) throw new ApiError(404, "RESOURCE_NOT_FOUND", "Doctor not found.");
    const until = new Date(now.getTime() + 45 * 60_000);
    await db.$transaction(async (tx) => {
      await tx.resource.update({
        where: { id: doc.id },
        data: {
          status: ResourceStatus.DELAYED,
          unavailableUntil: until,
          unavailableReason: "Chaos scenario: doctor delayed 45 minutes",
          version: { increment: 1 },
        },
      });
      await tx.eventLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          entityType: "Resource",
          entityId: doc.id,
          eventType: "DOCTOR_DELAY_RECORDED",
          reason: "Simulated 45-minute doctor delay",
          metadata: {
            code: doc.code,
            from: now.toISOString(),
            until: until.toISOString(),
            durationMinutes: 45,
          },
          occurredAt: now,
          simulationRunId: runId,
        },
      });
    });
    return { scenario: input.scenario, summary: `${doc.name} (${doc.code}) delayed 45 minutes.` };
  }

  if (input.scenario === "STATION_OUTAGE_60") {
    const stn = input.targetId
      ? await db.resource.findUnique({ where: { id: input.targetId } })
      : await db.resource.findFirst({ where: { code: "STN-USG-1" } });
    if (!stn) throw new ApiError(404, "RESOURCE_NOT_FOUND", "Station not found.");
    const until = new Date(now.getTime() + 60 * 60_000);
    await db.$transaction(async (tx) => {
      await tx.resource.update({
        where: { id: stn.id },
        data: {
          status: ResourceStatus.DOWN,
          unavailableUntil: until,
          unavailableReason: "Chaos scenario: equipment outage 60 minutes",
          version: { increment: 1 },
        },
      });
      await tx.eventLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          entityType: "Resource",
          entityId: stn.id,
          eventType: "RESOURCE_OUTAGE_RECORDED",
          reason: "Simulated 60-minute station outage",
          metadata: {
            code: stn.code,
            from: now.toISOString(),
            until: until.toISOString(),
            durationMinutes: 60,
          },
          occurredAt: now,
          simulationRunId: runId,
        },
      });
    });
    return { scenario: input.scenario, summary: `${stn.name} (${stn.code}) taken offline for 60 minutes.` };
  }

  if (input.scenario === "OVERRUN_15_TO_40") {
    // Record a completed overrun sample (40m actual vs 15m planned) on USG/CONSULT so rolling duration reacts!
    const tt = await db.testType.findFirst({ where: { code: "USG" } });
    const pat = await db.patient.create({
      data: {
        publicCode: randomDemoCode("PTO"),
        displayName: "Overrun Demo Patient",
        phone: "00000-88001",
        simulationRunId: runId,
      },
    });
    const visit = await db.visit.create({
      data: {
        publicRef: randomDemoCode("VO"),
        patientId: pat.id,
        visitDay: context.dayKey,
        type: VisitType.WALK_IN,
        arrivedAt: new Date(now.getTime() - 40 * 60_000),
        checkedInAt: new Date(now.getTime() - 40 * 60_000),
        status: VisitStatus.COMPLETED,
        simulationRunId: runId,
      },
    });
    const stn = await db.resource.findFirst({ where: { code: "STN-USG-2" } });
    await db.$transaction(async (tx) => {
      await tx.visitStep.create({
        data: {
          visitId: visit.id,
          testTypeId: tt!.id,
          status: StepStatus.COMPLETED,
          eligibleSince: new Date(now.getTime() - 40 * 60_000),
          startedAt: new Date(now.getTime() - 40 * 60_000),
          completedAt: now,
          actualDurationMinutes: 40,
          assignedResourceId: stn?.id ?? null,
          simulationRunId: runId,
        },
      });
      await tx.eventLog.create({
        data: {
          actorId: actor.id,
          actorRole: actor.role,
          entityType: "Visit",
          entityId: visit.id,
          eventType: "CHAOS_OVERRUN_RECORDED",
          reason: "Simulated procedure overrun: planned 15 min, actual 40 min",
          metadata: { testCode: "USG", plannedMinutes: 15, actualMinutes: 40 },
          occurredAt: now,
          simulationRunId: runId,
        },
      });
    });
    return { scenario: input.scenario, summary: "Recorded 40-min Ultrasound overrun (planned 15 min)." };
  }

  if (input.scenario === "NO_SHOW_AND_RETURN") {
    const tt = await db.testType.findFirst({ where: { code: "CBC" } });
    const pat = await db.patient.create({
      data: {
        publicCode: randomDemoCode("PTN"),
        displayName: "Returning No-Show Patient",
        phone: "00000-77001",
        simulationRunId: runId,
      },
    });
    const visit = await db.visit.create({
      data: {
        publicRef: randomDemoCode("VN"),
        patientId: pat.id,
        visitDay: context.dayKey,
        type: VisitType.WALK_IN,
        arrivedAt: new Date(now.getTime() - 45 * 60_000),
        checkedInAt: new Date(now.getTime() - 45 * 60_000),
        status: VisitStatus.CHECKED_IN,
        simulationRunId: runId,
      },
    });
    const step = await db.visitStep.create({
      data: {
        visitId: visit.id,
        testTypeId: tt!.id,
        status: StepStatus.NO_SHOW,
        eligibleSince: new Date(now.getTime() - 45 * 60_000),
        calledAt: new Date(now.getTime() - 15 * 60_000),
        noShowHoldExpiresAt: new Date(now.getTime() - 5 * 60_000),
        simulationRunId: runId,
      },
    });
    await db.eventLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        entityType: "VisitStep",
        entityId: step.id,
        eventType: "CHAOS_NO_SHOW_READY_TO_REQUEUE",
        reason: "Patient called 15 min ago, hold expired; ready for reception requeue",
        occurredAt: now,
        simulationRunId: runId,
      },
    });
    return { scenario: input.scenario, summary: "Created expired NO_SHOW step ready to requeue with capped retained credit." };
  }

  if (input.scenario === "EARLY_ARRIVAL") {
    const tt = await db.testType.findFirst({ where: { code: "CONSULT" } });
    const pat = await db.patient.create({
      data: {
        publicCode: randomDemoCode("PTE"),
        displayName: "Early Arrival Patient",
        phone: "00000-66001",
        simulationRunId: runId,
      },
    });
    const apptTime = new Date(now.getTime() + 105 * 60_000);
    const visit = await db.visit.create({
      data: {
        publicRef: randomDemoCode("VE"),
        patientId: pat.id,
        visitDay: context.dayKey,
        type: VisitType.APPOINTMENT,
        appointmentAt: apptTime,
        arrivedAt: now,
        checkedInAt: now,
        status: VisitStatus.CHECKED_IN,
        simulationRunId: runId,
      },
    });
    await db.visitStep.create({
      data: {
        visitId: visit.id,
        testTypeId: tt!.id,
        status: StepStatus.READY,
        eligibleSince: now,
        simulationRunId: runId,
      },
    });
    return { scenario: input.scenario, summary: "Added appointment arriving 105 min early (held outside early window)." };
  }

  if (input.scenario === "LATE_ARRIVAL") {
    const tt = await db.testType.findFirst({ where: { code: "CONSULT" } });
    const pat = await db.patient.create({
      data: {
        publicCode: randomDemoCode("PTL"),
        displayName: "Late Arrival Patient",
        phone: "00000-55001",
        simulationRunId: runId,
      },
    });
    const apptTime = new Date(now.getTime() - 45 * 60_000);
    const visit = await db.visit.create({
      data: {
        publicRef: randomDemoCode("VL"),
        patientId: pat.id,
        visitDay: context.dayKey,
        type: VisitType.APPOINTMENT,
        appointmentAt: apptTime,
        arrivedAt: now,
        checkedInAt: now,
        convertedToWalkInAt: now,
        status: VisitStatus.CHECKED_IN,
        simulationRunId: runId,
      },
    });
    await db.visitStep.create({
      data: {
        visitId: visit.id,
        testTypeId: tt!.id,
        status: StepStatus.READY,
        eligibleSince: now,
        simulationRunId: runId,
      },
    });
    return { scenario: input.scenario, summary: "Added appointment arriving 45 min late (converted to walk-in from now)." };
  }

  if (input.scenario === "PROLONGED_WAIT_90") {
    const tt = await db.testType.findFirst({ where: { code: "CBC" } });
    const pat = await db.patient.create({
      data: {
        publicCode: randomDemoCode("PTW"),
        displayName: "Prolonged Wait Walk-In",
        phone: "00000-44001",
        simulationRunId: runId,
      },
    });
    const eligibleAt = new Date(now.getTime() - 92 * 60_000);
    const visit = await db.visit.create({
      data: {
        publicRef: randomDemoCode("VW"),
        patientId: pat.id,
        visitDay: context.dayKey,
        type: VisitType.WALK_IN,
        arrivedAt: eligibleAt,
        checkedInAt: eligibleAt,
        status: VisitStatus.CHECKED_IN,
        simulationRunId: runId,
      },
    });
    await db.visitStep.create({
      data: {
        visitId: visit.id,
        testTypeId: tt!.id,
        status: StepStatus.READY,
        eligibleSince: eligibleAt,
        simulationRunId: runId,
      },
    });
    return { scenario: input.scenario, summary: "Added walk-in waiting 92 min (escalated to Tier 1)." };
  }

  // MULTI_TEST_DEMO: CBC + USG -> CONSULT
  const tests = await db.testType.findMany({
    where: { code: { in: ["CBC", "USG", "CONSULT"] } },
  });
  const byCode = new Map(tests.map((t) => [t.code, t]));
  const pat = await db.patient.create({
    data: {
      publicCode: randomDemoCode("PTM"),
      displayName: "Multi-Test Flow Patient",
      phone: "00000-33001",
      simulationRunId: runId,
    },
  });
  const visit = await db.visit.create({
    data: {
      publicRef: randomDemoCode("VM"),
      patientId: pat.id,
      visitDay: context.dayKey,
      type: VisitType.WALK_IN,
      arrivedAt: now,
      checkedInAt: now,
      status: VisitStatus.CHECKED_IN,
      simulationRunId: runId,
    },
  });
  const sCbc = await db.visitStep.create({
    data: {
      visitId: visit.id,
      testTypeId: byCode.get("CBC")!.id,
      status: StepStatus.READY,
      eligibleSince: now,
      simulationRunId: runId,
    },
  });
  const sUsg = await db.visitStep.create({
    data: {
      visitId: visit.id,
      testTypeId: byCode.get("USG")!.id,
      status: StepStatus.READY,
      eligibleSince: now,
      simulationRunId: runId,
    },
  });
  const sConsult = await db.visitStep.create({
    data: {
      visitId: visit.id,
      testTypeId: byCode.get("CONSULT")!.id,
      status: StepStatus.BLOCKED,
      simulationRunId: runId,
    },
  });
  await db.stepDependency.createMany({
    data: [
      { visitStepId: sConsult.id, dependsOnStepId: sCbc.id },
      { visitStepId: sConsult.id, dependsOnStepId: sUsg.id },
    ],
  });
  await db.resourceAssignment.count({ where: { state: AssignmentState.ACTIVE } });
  await db.simulationState.update({
    where: { key: "default" },
    data: { mode: ClockMode.DEMO },
  });
  return {
    scenario: input.scenario,
    summary: `Created multi-test visit ${visit.publicRef} (CBC + USG -> Consultation blocked).`,
    visitId: visit.id,
  };
}

/**
 * Runs the pure FIFO vs FlowDesk comparison simulator and stores both runs in SimulationRun.
 */
export async function runAndPersistComparison() {
  const db = getDb();
  const dbResources = await db.resource.findMany({
    include: { capabilities: { include: { testType: true } } },
    orderBy: { code: "asc" },
  });
  const testTypes = await db.testType.findMany();
  const testMap = new Map(testTypes.map((t) => [t.code, t]));

  const rng = createSeededRng(`${SEED_STRING}-sim-durations`);
  const dayStartMs = makeIstInstant(DEMO_DAY_KEY, 0, 0).getTime();
  const minToMs = (m: number) => dayStartMs + m * 60_000;

  const { generateDeterministicDataset } = await import("../../../prisma/seed-data");
  const dataset = generateDeterministicDataset(SEED_STRING, DEMO_DAY_KEY);

  const engineResources: EngineResource[] = dbResources.map((res) => ({
    id: res.code,
    code: res.code,
    name: res.name,
    category: res.category,
    roomLabel: res.roomLabel,
    capabilityTestTypeIds: res.capabilities.map((c) => c.testType.code),
    status: "AVAILABLE",
    shiftStartMs: minToMs(res.shiftStartMinute),
    shiftEndMs: minToMs(res.shiftEndMinute),
    breakStartMs: res.breakStartMinute != null ? minToMs(res.breakStartMinute) : null,
    breakEndMs: res.breakEndMinute != null ? minToMs(res.breakEndMinute) : null,
  }));

  const tasks: SimulatorTaskInput[] = [];
  for (const visit of dataset.visits) {
    const stepIdMap = new Map<string, string>();
    for (const s of visit.steps) {
      stepIdMap.set(s.localKey, `${visit.visitPublicRef}-${s.localKey}`);
    }
    for (const s of visit.steps) {
      const test = testMap.get(s.testTypeCode)!;
      const durFactor = 0.85 + rng() * 0.3;
      tasks.push({
        task: {
          id: stepIdMap.get(s.localKey)!,
          visitId: visit.visitPublicRef,
          patientId: visit.patientPublicCode,
          patientPublicCode: visit.patientPublicCode,
          visitPublicRef: visit.visitPublicRef,
          visitType: visit.type,
          visitStatus: "REGISTERED",
          patientPresent: false,
          testTypeId: test.code,
          testTypeCode: test.code,
          testTypeName: test.name,
          requiredCategory: test.resourceCategory,
          expectedDurationMinutes: test.expectedDurationMinutes,
          status: s.dependsOnKeys.length > 0 ? "BLOCKED" : "READY",
          urgent: false,
          appointmentAtMs:
            visit.scheduledMinuteOfDay != null
              ? minToMs(visit.scheduledMinuteOfDay)
              : null,
          arrivedAtMs: minToMs(visit.arrivedMinuteOfDay),
          checkedInAtMs: null,
          eligibleSinceMs: null,
          retainedCreditMinutes: 0,
          displacementCreditMinutes: 0,
          requeueCount: 0,
          dependencyStepIds: s.dependsOnKeys.map((k) => stepIdMap.get(k)!),
          completedDependencyStepIds: [],
        },
        actualDurationMinutes: Math.max(
          3,
          Math.round(test.expectedDurationMinutes * durFactor),
        ),
        releaseAtMs: minToMs(visit.arrivedMinuteOfDay),
      });
    }
  }

  const fixture: SimulatorFixture = {
    scenarioName: "500-patient-day-with-morning-disruptions",
    seed: SEED_STRING,
    startMs: minToMs(480),
    endMs: minToMs(1200),
    stepMinutes: 1,
    resources: engineResources,
    tasks,
    disruptions: [
      {
        resourceId: "DOC-03",
        kind: "DELAY",
        startMs: minToMs(540),
        endMs: minToMs(585),
        reason: "Doctor 45m late arrival",
      },
      {
        resourceId: "STN-USG-1",
        kind: "DOWN",
        startMs: minToMs(570),
        endMs: minToMs(630),
        reason: "Ultrasound station 60m outage",
      },
    ],
  };

  const fifo = runQueueSimulation(fixture, "FIFO", DEFAULT_SCHEDULING_POLICY);
  const flowdesk = runQueueSimulation(fixture, "FLOWDESK", DEFAULT_SCHEDULING_POLICY);

  const [fifoRow, flowdeskRow] = await Promise.all([
    db.simulationRun.create({
      data: {
        scenarioName: fixture.scenarioName,
        seed: fixture.seed,
        policy: SimulationPolicy.FIFO,
        policyVersion: DEFAULT_SCHEDULING_POLICY.policyVersion,
        simulatedStart: new Date(fixture.startMs),
        simulatedEnd: new Date(fixture.endMs),
        summary: fifo.summary as object,
        config: { disruptions: fixture.disruptions, stepMinutes: fixture.stepMinutes } as object,
      },
    }),
    db.simulationRun.create({
      data: {
        scenarioName: fixture.scenarioName,
        seed: fixture.seed,
        policy: SimulationPolicy.FLOWDESK,
        policyVersion: DEFAULT_SCHEDULING_POLICY.policyVersion,
        simulatedStart: new Date(fixture.startMs),
        simulatedEnd: new Date(fixture.endMs),
        summary: flowdesk.summary as object,
        config: { disruptions: fixture.disruptions, stepMinutes: fixture.stepMinutes } as object,
      },
    }),
  ]);

  return {
    fifo: { id: fifoRow.id, ...fifo.summary },
    flowdesk: { id: flowdeskRow.id, ...flowdesk.summary },
    note: "Simulation results on fictional sample data; not production or clinical outcome evidence.",
  };
}
