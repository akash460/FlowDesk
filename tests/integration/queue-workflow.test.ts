import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ClockMode,
  PrismaClient,
  ResourceCategory,
  ResourceStatus,
  StaffRole,
  StepStatus,
  VisitStatus,
  VisitType,
} from "@prisma/client";
import { resetEnvCacheForTests } from "@/lib/env";
import { makeIstInstant } from "@/lib/clock";
import { assertStaffRecordValid } from "@/lib/auth";
import { assertAcyclicDependencies } from "@/server/services/patientVisitService";
import {
  approveAndCallNext,
  completeStep,
  startStep,
} from "@/server/services/queueService";
import { updateResourceAvailability } from "@/server/services/resourceService";

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://akashagrahari@localhost:5432/flowdesk_test?schema=public";

let prisma: PrismaClient;

describe("Queue Integration Workflows & Optimistic Concurrency (PRD 16.2)", () => {
  const runId = `int-${Date.now()}`;
  const dayKey = "2026-12-20";
  const eightAm = makeIstInstant(dayKey, 8, 0);

  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_DB_URL;
    process.env.DIRECT_URL = TEST_DB_URL;
    process.env.APP_URL = "http://localhost:3000";
    process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = "EXAMPLE_CLERK_PUBLISHABLE_KEY";
    process.env.CLERK_SECRET_KEY = "FAKE_CLERK_SECRET_KEY";
    process.env.DEV_AUTH_STUB = "false";
    process.env.DEMO_MODE = "true";
    process.env.PUBLIC_TOKEN_PEPPER = "FAKE_INT_TEST_PEPPER_AT_LEAST_32_CHARS_LONG";
    resetEnvCacheForTests();

    prisma = new PrismaClient({ datasources: { db: { url: TEST_DB_URL } } });
    await prisma.$connect();

    await prisma.simulationState.upsert({
      where: { key: "default" },
      update: {
        mode: ClockMode.DEMO,
        dayKey,
        simulatedAt: eightAm,
        activeRunId: runId,
      },
      create: {
        key: "default",
        mode: ClockMode.DEMO,
        dayKey,
        simulatedAt: eightAm,
        activeRunId: runId,
      },
    });
  });

  afterAll(async () => {
    await prisma.eventLog.deleteMany({ where: { simulationRunId: runId } });
    await prisma.resourceAssignment.deleteMany({ where: { simulationRunId: runId } });
    await prisma.visitStep.deleteMany({ where: { simulationRunId: runId } });
    await prisma.visit.deleteMany({ where: { simulationRunId: runId } });
    await prisma.patient.deleteMany({ where: { simulationRunId: runId } });
    await prisma.$disconnect();
  });

  it("rejects self-loops and cyclic dependencies before persisting", () => {
    expect(() =>
      assertAcyclicDependencies(["a"], [{ from: "a", to: "a" }]),
    ).toThrow(/itself/i);

    expect(() =>
      assertAcyclicDependencies(
        ["a", "b", "c"],
        [
          { from: "a", to: "b" },
          { from: "b", to: "c" },
          { from: "c", to: "a" },
        ],
      ),
    ).toThrow(/cycles/i);

    expect(() =>
      assertAcyclicDependencies(
        ["cbc", "usg", "consult"],
        [
          { from: "consult", to: "cbc" },
          { from: "consult", to: "usg" },
        ],
      ),
    ).not.toThrow();
  });

  it("27. concurrent approveAndCallNext: exactly ONE succeeds and the other gets 409; stores DecisionSnapshot", async () => {
    const rec = await prisma.staffUser.create({
      data: {
        clerkUserId: `${runId}-rec`,
        displayName: "Receptionist",
        email: `${runId}-rec@example.invalid`,
        role: StaffRole.RECEPTIONIST,
      },
    });
    const staffAuth = assertStaffRecordValid(rec);

    const tt = await prisma.testType.upsert({
      where: { code: "CBC" },
      update: {},
      create: {
        code: "CBC",
        name: "Complete Blood Count",
        resourceCategory: ResourceCategory.STATION,
        expectedDurationMinutes: 5,
      },
    });

    const res = await prisma.resource.create({
      data: {
        code: `STN-${runId.slice(-6)}`,
        name: "Concurrent Lab Bay",
        category: ResourceCategory.STATION,
        specialtyOrZone: "Lab",
        roomLabel: "Lab Room C",
        shiftStartMinute: 480,
        shiftEndMinute: 1200,
        status: ResourceStatus.AVAILABLE,
        version: 1,
        simulationRunId: runId,
      },
    });
    await prisma.resourceCapability.create({
      data: { resourceId: res.id, testTypeId: tt.id },
    });

    const pat = await prisma.patient.create({
      data: {
        publicCode: `PT-${runId.slice(-6)}`,
        displayName: "Concurrent Test Patient",
        simulationRunId: runId,
      },
    });
    const visit = await prisma.visit.create({
      data: {
        publicRef: `V-${runId.slice(-6)}`,
        patientId: pat.id,
        visitDay: dayKey,
        type: VisitType.WALK_IN,
        arrivedAt: eightAm,
        checkedInAt: eightAm,
        status: VisitStatus.CHECKED_IN,
        simulationRunId: runId,
      },
    });
    const step = await prisma.visitStep.create({
      data: {
        visitId: visit.id,
        testTypeId: tt.id,
        status: StepStatus.READY,
        eligibleSince: eightAm,
        version: 1,
        simulationRunId: runId,
      },
    });

    const payload = {
      resourceId: res.id,
      visitStepId: step.id,
      expectedStepVersion: 1,
      expectedResourceVersion: 1,
    };

    const [a, b] = await Promise.allSettled([
      approveAndCallNext(payload, staffAuth),
      approveAndCallNext(payload, staffAuth),
    ]);

    const fulfilled = [a, b].filter((r) => r.status === "fulfilled");
    const rejected = [a, b].filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      statusCode: 409,
    });

    // Verify DecisionSnapshot persisted with simulated occurredAt & real wall-clock recordedAt
    const ev = await prisma.eventLog.findFirst({
      where: {
        entityId: step.id,
        eventType: "CALL_NEXT_APPROVED",
      },
    });
    expect(ev).not.toBeNull();
    expect(ev?.occurredAt.toISOString()).toBe(eightAm.toISOString());
    expect(Math.abs((ev?.recordedAt.getTime() ?? 0) - Date.now())).toBeLessThan(60_000);
    expect((ev?.metadata as Record<string, unknown>)?.policyHash).toBeTruthy();

    // Complete lifecycle: CALLED -> IN_PROGRESS -> COMPLETED (and invalid outage rejected while active)
    const started = await startStep(step.id, 2, staffAuth);
    expect(started?.status).toBe(StepStatus.IN_PROGRESS);

    const mgr = await prisma.staffUser.create({
      data: {
        clerkUserId: `${runId}-mgr`,
        displayName: "Manager",
        email: `${runId}-mgr@example.invalid`,
        role: StaffRole.MANAGER,
      },
    });
    await expect(
      updateResourceAvailability(
        res.id,
        { status: "DOWN", durationMinutes: 30, reason: "Outage test" },
        assertStaffRecordValid(mgr),
      ),
    ).rejects.toMatchObject({ statusCode: 409 });

    const done = await completeStep(step.id, 3, staffAuth);
    expect(done?.status).toBe(StepStatus.COMPLETED);
  });
});
