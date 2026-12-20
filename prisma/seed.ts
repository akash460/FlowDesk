import crypto from "node:crypto";
import {
  ClockMode,
  Prisma,
  PrismaClient,
  ResourceCategory,
  ResourceStatus,
  StaffRole,
  StepStatus,
  VisitStatus,
  VisitType,
} from "@prisma/client";
import {
  DEFAULT_POLICY_VERSION,
  DEFAULT_SCHEDULING_POLICY,
} from "../src/lib/engine/policy";
import {
  createSeededRng,
  DEMO_DAY_KEY,
  DEMO_RUN_ID,
  generateDeterministicDataset,
  minuteOfDayToDate,
  SEED_STRING,
} from "./seed-data";

const prisma = new PrismaClient();

function parseArgValue(prefix: string): string | null {
  const match = process.argv.find((arg) => arg.startsWith(prefix));
  return match ? match.slice(prefix.length) : null;
}

function assertSeedSafe(): void {
  const marker = process.env.SEED_ENVIRONMENT_MARKER ?? "development";
  const allowSeed = process.env.ALLOW_SEED === "true";
  const confirmed = process.argv.includes("--confirm-production-seed");
  const isProdMarker =
    marker.toLowerCase() === "production" ||
    process.env.NODE_ENV === "production";

  if (isProdMarker && !(allowSeed && confirmed)) {
    throw new Error(
      "REFUSED: Seed script will not run against a production environment without ALLOW_SEED=true and --confirm-production-seed.",
    );
  }
}

export async function runSeed(snapshot: "day-start" | "midday"): Promise<void> {
  const dataset = generateDeterministicDataset(SEED_STRING, DEMO_DAY_KEY);
  const rng = createSeededRng(`${SEED_STRING}-${snapshot}`);

  const anchorMinute = snapshot === "midday" ? 660 : 480; // 11:00 IST or 08:00 IST
  const operationalAnchor = minuteOfDayToDate(DEMO_DAY_KEY, anchorMinute);

  // Clean existing rows tagged with the baseline demo run ID only (isolated reset safety).
  await prisma.$transaction([
    prisma.eventLog.deleteMany({ where: { simulationRunId: DEMO_RUN_ID } }),
    prisma.resourceAssignment.deleteMany({ where: { simulationRunId: DEMO_RUN_ID } }),
    prisma.visitStep.deleteMany({ where: { simulationRunId: DEMO_RUN_ID } }),
    prisma.visit.deleteMany({ where: { simulationRunId: DEMO_RUN_ID } }),
    prisma.patient.deleteMany({ where: { simulationRunId: DEMO_RUN_ID } }),
  ]);

  // Upsert 10 fictional test types
  const testTypeIdByCode = new Map<string, string>();
  for (const tt of dataset.testTypes) {
    const row = await prisma.testType.upsert({
      where: { code: tt.code },
      update: {
        name: tt.name,
        resourceCategory:
          tt.resourceCategory === "DOCTOR"
            ? ResourceCategory.DOCTOR
            : ResourceCategory.STATION,
        expectedDurationMinutes: tt.expectedDurationMinutes,
        description: tt.description,
        active: true,
      },
      create: {
        code: tt.code,
        name: tt.name,
        resourceCategory:
          tt.resourceCategory === "DOCTOR"
            ? ResourceCategory.DOCTOR
            : ResourceCategory.STATION,
        expectedDurationMinutes: tt.expectedDurationMinutes,
        description: tt.description,
        active: true,
      },
    });
    testTypeIdByCode.set(tt.code, row.id);
  }

  // Upsert 12 Doctors + 8 Diagnostic Stations + capabilities
  const resourceIdByCode = new Map<string, string>();
  for (const res of dataset.resources) {
    const row = await prisma.resource.upsert({
      where: { code: res.code },
      update: {
        name: res.name,
        category:
          res.category === "DOCTOR"
            ? ResourceCategory.DOCTOR
            : ResourceCategory.STATION,
        specialtyOrZone: res.specialtyOrZone,
        roomLabel: res.roomLabel,
        shiftStartMinute: res.shiftStartMinute,
        shiftEndMinute: res.shiftEndMinute,
        breakStartMinute: res.breakStartMinute,
        breakEndMinute: res.breakEndMinute,
        status: ResourceStatus.AVAILABLE,
        unavailableUntil: null,
        unavailableReason: null,
        version: 1,
      },
      create: {
        code: res.code,
        name: res.name,
        category:
          res.category === "DOCTOR"
            ? ResourceCategory.DOCTOR
            : ResourceCategory.STATION,
        specialtyOrZone: res.specialtyOrZone,
        roomLabel: res.roomLabel,
        shiftStartMinute: res.shiftStartMinute,
        shiftEndMinute: res.shiftEndMinute,
        breakStartMinute: res.breakStartMinute,
        breakEndMinute: res.breakEndMinute,
        status: ResourceStatus.AVAILABLE,
        version: 1,
      },
    });
    resourceIdByCode.set(res.code, row.id);

    await prisma.resourceCapability.deleteMany({ where: { resourceId: row.id } });
    await prisma.resourceCapability.createMany({
      data: res.capabilities.map((capCode) => ({
        resourceId: row.id,
        testTypeId: testTypeIdByCode.get(capCode)!,
      })),
    });
  }

  // Upsert fictional staff accounts matching PRD 4.4 urgency matrix:
  // - 1 Manager WITH canAssignUrgency=true
  // - 1 Manager WITHOUT canAssignUrgency=false
  // - 1 Doctor WITH canAssignUrgency=true
  // - 1 Doctor WITHOUT canAssignUrgency=false
  // - 1 Receptionist (never allowed urgency)
  // - 1 Demo Reviewer (time-limited 14 days wall-clock, restricted demo scope)
  const reviewerExpiry = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  const doc1Id = resourceIdByCode.get("DOC-01") ?? null;
  const doc2Id = resourceIdByCode.get("DOC-02") ?? null;

  const staffSeeds = [
    {
      clerkUserId: "demo_clerk_mgr_urgent",
      displayName: "Vikram Seth (Manager — Clinical Urgency)",
      email: "mgr-urgent@example.invalid",
      role: StaffRole.MANAGER,
      canAssignUrgency: true,
      demoReviewer: false,
      accessExpiresAt: null,
      doctorResourceId: null,
    },
    {
      clerkUserId: "demo_clerk_mgr_ops",
      displayName: "Ankita Bose (Manager — Ops Only)",
      email: "mgr-ops@example.invalid",
      role: StaffRole.MANAGER,
      canAssignUrgency: false,
      demoReviewer: false,
      accessExpiresAt: null,
      doctorResourceId: null,
    },
    {
      clerkUserId: "demo_clerk_doc_01",
      displayName: "Dr. Meera Kulkarni",
      email: "doc01@example.invalid",
      role: StaffRole.DOCTOR,
      canAssignUrgency: true,
      demoReviewer: false,
      accessExpiresAt: null,
      doctorResourceId: doc1Id,
    },
    {
      clerkUserId: "demo_clerk_doc_02",
      displayName: "Dr. Arjun Nair",
      email: "doc02@example.invalid",
      role: StaffRole.DOCTOR,
      canAssignUrgency: false,
      demoReviewer: false,
      accessExpiresAt: null,
      doctorResourceId: doc2Id,
    },
    {
      clerkUserId: "demo_clerk_reception_01",
      displayName: "Sunita Rao (Reception)",
      email: "reception@example.invalid",
      role: StaffRole.RECEPTIONIST,
      canAssignUrgency: false,
      demoReviewer: false,
      accessExpiresAt: null,
      doctorResourceId: null,
    },
    {
      clerkUserId: "demo_clerk_reviewer",
      displayName: "Assessment Reviewer (Demo Scope)",
      email: "reviewer@example.invalid",
      role: StaffRole.MANAGER,
      canAssignUrgency: false,
      demoReviewer: true,
      accessExpiresAt: reviewerExpiry,
      doctorResourceId: null,
    },
  ];

  for (const s of staffSeeds) {
    await prisma.staffUser.upsert({
      where: { clerkUserId: s.clerkUserId },
      update: {
        displayName: s.displayName,
        role: s.role,
        active: true,
        canAssignUrgency: s.canAssignUrgency,
        demoReviewer: s.demoReviewer,
        accessExpiresAt: s.accessExpiresAt,
        doctorResourceId: s.doctorResourceId,
      },
      create: s,
    });
  }

  // Upsert default policy configuration
  await prisma.policyConfig.upsert({
    where: { key: "active" },
    update: {
      policyVersion: DEFAULT_POLICY_VERSION,
      values: DEFAULT_SCHEDULING_POLICY,
    },
    create: {
      key: "active",
      policyVersion: DEFAULT_POLICY_VERSION,
      values: DEFAULT_SCHEDULING_POLICY,
    },
  });

  // Upsert database-backed simulation clock
  await prisma.simulationState.upsert({
    where: { key: "default" },
    update: {
      mode: ClockMode.DEMO,
      dayKey: DEMO_DAY_KEY,
      simulatedAt: operationalAnchor,
      activeRunId: DEMO_RUN_ID,
      snapshotName: snapshot,
    },
    create: {
      key: "default",
      mode: ClockMode.DEMO,
      dayKey: DEMO_DAY_KEY,
      simulatedAt: operationalAnchor,
      activeRunId: DEMO_RUN_ID,
      snapshotName: snapshot,
    },
  });

  // Create 500 fictional patients, visits, steps, and acyclic dependencies
  const testExpectedMap = new Map(
    dataset.testTypes.map((t) => [t.code, t.expectedDurationMinutes]),
  );

  // Pick a few compatible resource pools for midday completed historical steps
  const compatibleResourcesByTest = new Map<string, string[]>();
  for (const tt of dataset.testTypes) {
    const ids = dataset.resources
      .filter((r) => r.capabilities.includes(tt.code))
      .map((r) => resourceIdByCode.get(r.code)!);
    compatibleResourcesByTest.set(tt.code, ids);
  }

  let completedHistoryCount = 0;

  const patientRows: Prisma.PatientCreateManyInput[] = [];
  const visitRows: Prisma.VisitCreateManyInput[] = [];
  const visitStepRows: Prisma.VisitStepCreateManyInput[] = [];
  const stepDepRows: Prisma.StepDependencyCreateManyInput[] = [];

  for (const v of dataset.visits) {
    const patientId = crypto.randomUUID();
    patientRows.push({
      id: patientId,
      publicCode: v.patientPublicCode,
      displayName: v.displayName,
      phone: v.phone,
      simulationRunId: DEMO_RUN_ID,
    });

    const isOpeningCohort = v.patientIndex < 20;
    const isMiddayHistorical =
      snapshot === "midday" && v.arrivedMinuteOfDay < anchorMinute - 45;
    const isCheckedInMidday =
      snapshot === "midday" &&
      !isMiddayHistorical &&
      v.arrivedMinuteOfDay <= anchorMinute;

    const checkedInAt =
      isOpeningCohort || isMiddayHistorical || isCheckedInMidday
        ? minuteOfDayToDate(DEMO_DAY_KEY, v.arrivedMinuteOfDay)
        : null;

    const appointmentAt =
      v.scheduledMinuteOfDay != null
        ? minuteOfDayToDate(DEMO_DAY_KEY, v.scheduledMinuteOfDay)
        : null;

    const visitStatus = isMiddayHistorical
      ? VisitStatus.COMPLETED
      : checkedInAt
        ? VisitStatus.CHECKED_IN
        : VisitStatus.REGISTERED;

    const visitId = crypto.randomUUID();
    visitRows.push({
      id: visitId,
      publicRef: v.visitPublicRef,
      patientId,
      visitDay: DEMO_DAY_KEY,
      type: v.type === "APPOINTMENT" ? VisitType.APPOINTMENT : VisitType.WALK_IN,
      appointmentAt,
      arrivedAt: checkedInAt,
      checkedInAt,
      status: visitStatus,
      simulationRunId: DEMO_RUN_ID,
    });

    const stepIdByLocalKey = new Map<string, string>();
    for (const step of v.steps) {
      const testTypeId = testTypeIdByCode.get(step.testTypeCode)!;
      const expectedMin = testExpectedMap.get(step.testTypeCode) ?? 10;
      const hasDeps = step.dependsOnKeys.length > 0;
      const stepId = crypto.randomUUID();

      if (isMiddayHistorical) {
        // Deterministic spread around expected duration (e.g., 80%–125%)
        const jitterFactor = 0.8 + rng() * 0.45;
        const actualMin = Math.max(3, Math.round(expectedMin * jitterFactor));
        const startOffset = hasDeps ? 25 : 8;
        const startedAt = minuteOfDayToDate(
          DEMO_DAY_KEY,
          Math.min(anchorMinute - 1, v.arrivedMinuteOfDay + startOffset),
        );
        const completedAt = new Date(startedAt.getTime() + actualMin * 60_000);
        const resPool = compatibleResourcesByTest.get(step.testTypeCode) ?? [];
        const chosenResId =
          resPool.length > 0
            ? resPool[v.patientIndex % resPool.length] ?? null
            : null;

        visitStepRows.push({
          id: stepId,
          visitId,
          testTypeId,
          status: StepStatus.COMPLETED,
          eligibleSince: checkedInAt,
          startedAt,
          completedAt,
          actualDurationMinutes: actualMin,
          assignedResourceId: chosenResId,
          simulationRunId: DEMO_RUN_ID,
        });
        stepIdByLocalKey.set(step.localKey, stepId);
        completedHistoryCount += 1;
      } else {
        const status =
          !checkedInAt || hasDeps ? StepStatus.BLOCKED : StepStatus.READY;
        const eligibleSince = checkedInAt && !hasDeps ? checkedInAt : null;

        visitStepRows.push({
          id: stepId,
          visitId,
          testTypeId,
          status,
          eligibleSince,
          simulationRunId: DEMO_RUN_ID,
        });
        stepIdByLocalKey.set(step.localKey, stepId);
      }
    }

    // Create dependency edges (acyclic by construction in seed-data.ts)
    for (const step of v.steps) {
      const dependentId = stepIdByLocalKey.get(step.localKey)!;
      for (const depKey of step.dependsOnKeys) {
        const predId = stepIdByLocalKey.get(depKey)!;
        stepDepRows.push({
          visitStepId: dependentId,
          dependsOnStepId: predId,
        });
      }
    }
  }

  // Bulk insert in dependency order (4 round-trips instead of ~2,500 sequential queries).
  await prisma.$transaction([
    prisma.patient.createMany({ data: patientRows }),
    prisma.visit.createMany({ data: visitRows }),
    prisma.visitStep.createMany({ data: visitStepRows }),
    prisma.stepDependency.createMany({ data: stepDepRows }),
  ]);

  // Record one illustrative historical outage event in midday snapshot so insights reflect real events
  if (snapshot === "midday") {
    const xrayId = resourceIdByCode.get("STN-XRAY-1");
    if (xrayId) {
      const outageStart = minuteOfDayToDate(DEMO_DAY_KEY, 570); // 09:30
      const outageEnd = minuteOfDayToDate(DEMO_DAY_KEY, 600); // 10:00
      await prisma.eventLog.create({
        data: {
          entityType: "Resource",
          entityId: xrayId,
          eventType: "RESOURCE_OUTAGE_RECORDED",
          reason: "Seeded midday demo outage (calibration check)",
          metadata: {
            status: "DOWN",
            from: outageStart.toISOString(),
            until: outageEnd.toISOString(),
          },
          occurredAt: outageStart,
          simulationRunId: DEMO_RUN_ID,
        },
      });
    }
  }

  // Record seed event
  await prisma.eventLog.create({
    data: {
      entityType: "SimulationState",
      entityId: "default",
      eventType: "BASELINE_SEEDED",
      reason:
        snapshot === "midday"
          ? "Sample midday clinic state loaded"
          : "Sample clinic day ready (8:00 AM)",
      metadata: {
        seed: SEED_STRING,
        snapshot,
        visits: dataset.visits.length,
        completedHistoryCount,
        dayKey: DEMO_DAY_KEY,
      },
      occurredAt: operationalAnchor,
      simulationRunId: DEMO_RUN_ID,
    },
  });

  process.stdout.write(
    `Seeded FlowDesk (${snapshot}) — ${dataset.visits.length} visits, ${dataset.resources.length} resources, ${dataset.testTypes.length} test types, ${completedHistoryCount} historical completions.\n`,
  );
}

if (require.main === module) {
  assertSeedSafe();
  const snapArg = parseArgValue("--snapshot=") ?? "day-start";
  if (snapArg !== "day-start" && snapArg !== "midday") {
    throw new Error(`Invalid --snapshot value: ${snapArg}. Use day-start or midday.`);
  }
  runSeed(snapArg)
    .then(() => prisma.$disconnect())
    .catch(async (err) => {
      process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
      await prisma.$disconnect();
      process.exit(1);
    });
}
