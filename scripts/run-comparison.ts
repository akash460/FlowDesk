import {
  DEFAULT_SCHEDULING_POLICY,
  runQueueSimulation,
  type EngineResource,
  type SimulatorFixture,
  type SimulatorTaskInput,
} from "../src/lib/engine";
import { makeIstInstant } from "../src/lib/clock";
import {
  createSeededRng,
  DEMO_DAY_KEY,
  generateDeterministicDataset,
  SEED_STRING,
} from "../prisma/seed-data";

export function buildComparisonFixture(): SimulatorFixture {
  const dataset = generateDeterministicDataset(SEED_STRING, DEMO_DAY_KEY);
  const rng = createSeededRng(`${SEED_STRING}-sim-durations`);
  const dayStartMs = makeIstInstant(DEMO_DAY_KEY, 0, 0).getTime();
  const minToMs = (m: number) => dayStartMs + m * 60_000;
  const testMap = new Map(dataset.testTypes.map((t) => [t.code, t]));

  const resources: EngineResource[] = dataset.resources.map((res) => ({
    id: res.code,
    code: res.code,
    name: res.name,
    category: res.category,
    roomLabel: res.roomLabel,
    capabilityTestTypeIds: [...res.capabilities],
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
      const actualDurationMinutes = Math.max(
        3,
        Math.round(test.expectedDurationMinutes * durFactor),
      );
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
        actualDurationMinutes,
        releaseAtMs: minToMs(visit.arrivedMinuteOfDay),
      });
    }
  }

  return {
    scenarioName: "500-patient-day-with-morning-disruptions",
    seed: SEED_STRING,
    startMs: minToMs(480),
    endMs: minToMs(1200),
    stepMinutes: 1,
    resources,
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
}

if (require.main === module) {
  const fixture = buildComparisonFixture();
  const fifo = runQueueSimulation(fixture, "FIFO", DEFAULT_SCHEDULING_POLICY);
  const flowdesk = runQueueSimulation(
    fixture,
    "FLOWDESK",
    DEFAULT_SCHEDULING_POLICY,
  );
  process.stdout.write(
    `${JSON.stringify({ fifo: fifo.summary, flowdesk: flowdesk.summary }, null, 2)}\n`,
  );
}
