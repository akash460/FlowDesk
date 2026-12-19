import { makeIstInstant } from "../src/lib/clock";

export const SEED_STRING = "flowdesk-v1-seed-2026";
export const DEMO_DAY_KEY = "2026-12-20";
export const DEMO_RUN_ID = "demo-baseline-v1";

/** Deterministic Mulberry32 PRNG — never uses Math.random(). */
export function createSeededRng(seedText: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedText.length; i += 1) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = h >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeNonSequentialCode(prefix: string, index: number, rng: () => number): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let chars = "";
  const mix = (index * 2654435761) >>> 0;
  let value = mix ^ Math.floor(rng() * 0xffffffff);
  for (let i = 0; i < 6; i += 1) {
    chars += alphabet[Math.abs(value) % alphabet.length]!;
    value = Math.floor(value / alphabet.length) ^ (i * 97 + index * 31);
  }
  return `${prefix}-${chars}`;
}

export interface SeedTestType {
  code: string;
  name: string;
  resourceCategory: "STATION" | "DOCTOR";
  expectedDurationMinutes: number;
  description: string;
}

export const SEED_TEST_TYPES: ReadonlyArray<SeedTestType> = [
  {
    code: "CBC",
    name: "Complete Blood Count",
    resourceCategory: "STATION",
    expectedDurationMinutes: 5,
    description: "Hematology sample collection (fictional catalogue item)",
  },
  {
    code: "GLU",
    name: "Blood Glucose",
    resourceCategory: "STATION",
    expectedDurationMinutes: 4,
    description: "Blood glucose sample draw (fictional catalogue item)",
  },
  {
    code: "LIPID",
    name: "Lipid Profile",
    resourceCategory: "STATION",
    expectedDurationMinutes: 6,
    description: "Lipid panel sample draw (fictional catalogue item)",
  },
  {
    code: "URINE",
    name: "Urine Routine",
    resourceCategory: "STATION",
    expectedDurationMinutes: 5,
    description: "Routine urine sample drop-off (fictional catalogue item)",
  },
  {
    code: "THYROID",
    name: "Thyroid Profile",
    resourceCategory: "STATION",
    expectedDurationMinutes: 5,
    description: "Thyroid panel sample draw (fictional catalogue item)",
  },
  {
    code: "LFT",
    name: "Liver Function Test",
    resourceCategory: "STATION",
    expectedDurationMinutes: 5,
    description: "Liver panel sample draw (fictional catalogue item)",
  },
  {
    code: "ECG",
    name: "ECG",
    resourceCategory: "STATION",
    expectedDurationMinutes: 12,
    description: "Resting electrocardiogram station (fictional catalogue item)",
  },
  {
    code: "USG",
    name: "Ultrasound",
    resourceCategory: "STATION",
    expectedDurationMinutes: 15,
    description: "Ultrasound imaging bay (fictional catalogue item)",
  },
  {
    code: "XRAY",
    name: "X-Ray",
    resourceCategory: "STATION",
    expectedDurationMinutes: 13,
    description: "Digital radiography bay (fictional catalogue item)",
  },
  {
    code: "CONSULT",
    name: "Doctor Consultation",
    resourceCategory: "DOCTOR",
    expectedDurationMinutes: 15,
    description: "In-person physician consultation (fictional catalogue item)",
  },
];

export interface SeedResource {
  code: string;
  name: string;
  category: "DOCTOR" | "STATION";
  specialtyOrZone: string;
  roomLabel: string;
  shiftStartMinute: number;
  shiftEndMinute: number;
  breakStartMinute: number | null;
  breakEndMinute: number | null;
  capabilities: string[];
}

export const SEED_RESOURCES: ReadonlyArray<SeedResource> = [
  // 12 Doctors (varied shifts across 08:00–20:00 IST)
  { code: "DOC-01", name: "Dr. Meera Kulkarni", category: "DOCTOR", specialtyOrZone: "Internal Medicine", roomLabel: "Consult Room 1", shiftStartMinute: 480, shiftEndMinute: 1200, breakStartMinute: 780, breakEndMinute: 810, capabilities: ["CONSULT"] },
  { code: "DOC-02", name: "Dr. Arjun Nair", category: "DOCTOR", specialtyOrZone: "General Physician", roomLabel: "Consult Room 2", shiftStartMinute: 480, shiftEndMinute: 1200, breakStartMinute: 810, breakEndMinute: 840, capabilities: ["CONSULT"] },
  { code: "DOC-03", name: "Dr. Priya Deshmukh", category: "DOCTOR", specialtyOrZone: "Internal Medicine", roomLabel: "Consult Room 3", shiftStartMinute: 480, shiftEndMinute: 1200, breakStartMinute: 780, breakEndMinute: 810, capabilities: ["CONSULT"] },
  { code: "DOC-04", name: "Dr. Rohan Chatterjee", category: "DOCTOR", specialtyOrZone: "Cardiology", roomLabel: "Consult Room 4", shiftStartMinute: 480, shiftEndMinute: 1200, breakStartMinute: 840, breakEndMinute: 870, capabilities: ["CONSULT"] },
  { code: "DOC-05", name: "Dr. Kavita Iyer", category: "DOCTOR", specialtyOrZone: "Endocrinology", roomLabel: "Consult Room 5", shiftStartMinute: 480, shiftEndMinute: 1200, breakStartMinute: 780, breakEndMinute: 810, capabilities: ["CONSULT"] },
  { code: "DOC-06", name: "Dr. Siddharth Verma", category: "DOCTOR", specialtyOrZone: "General Physician", roomLabel: "Consult Room 6", shiftStartMinute: 480, shiftEndMinute: 1200, breakStartMinute: 810, breakEndMinute: 840, capabilities: ["CONSULT"] },
  { code: "DOC-07", name: "Dr. Ananya Rao", category: "DOCTOR", specialtyOrZone: "Family Medicine", roomLabel: "Consult Room 7", shiftStartMinute: 480, shiftEndMinute: 960, breakStartMinute: 720, breakEndMinute: 750, capabilities: ["CONSULT"] },
  { code: "DOC-08", name: "Dr. Vivek Menon", category: "DOCTOR", specialtyOrZone: "Internal Medicine", roomLabel: "Consult Room 8", shiftStartMinute: 480, shiftEndMinute: 960, breakStartMinute: 750, breakEndMinute: 780, capabilities: ["CONSULT"] },
  { code: "DOC-09", name: "Dr. Neha Kapoor", category: "DOCTOR", specialtyOrZone: "General Physician", roomLabel: "Consult Room 9", shiftStartMinute: 480, shiftEndMinute: 960, breakStartMinute: 720, breakEndMinute: 750, capabilities: ["CONSULT"] },
  { code: "DOC-10", name: "Dr. Karthik Subramanian", category: "DOCTOR", specialtyOrZone: "Family Medicine", roomLabel: "Consult Room 10", shiftStartMinute: 720, shiftEndMinute: 1200, breakStartMinute: 960, breakEndMinute: 990, capabilities: ["CONSULT"] },
  { code: "DOC-11", name: "Dr. Sneha Joshi", category: "DOCTOR", specialtyOrZone: "Internal Medicine", roomLabel: "Consult Room 11", shiftStartMinute: 720, shiftEndMinute: 1200, breakStartMinute: 990, breakEndMinute: 1020, capabilities: ["CONSULT"] },
  { code: "DOC-12", name: "Dr. Devendra Singh", category: "DOCTOR", specialtyOrZone: "General Physician", roomLabel: "Consult Room 12", shiftStartMinute: 720, shiftEndMinute: 1200, breakStartMinute: 960, breakEndMinute: 990, capabilities: ["CONSULT"] },

  // 8 Diagnostic Stations (overlapping, non-identical capabilities)
  { code: "STN-LAB-1", name: "Lab Bay 1", category: "STATION", specialtyOrZone: "Phlebotomy", roomLabel: "Lab Wing, Bay 1", shiftStartMinute: 480, shiftEndMinute: 1200, breakStartMinute: 780, breakEndMinute: 810, capabilities: ["CBC", "GLU", "LIPID", "THYROID", "LFT"] },
  { code: "STN-LAB-2", name: "Lab Bay 2", category: "STATION", specialtyOrZone: "Phlebotomy", roomLabel: "Lab Wing, Bay 2", shiftStartMinute: 480, shiftEndMinute: 1200, breakStartMinute: 810, breakEndMinute: 840, capabilities: ["CBC", "GLU", "LIPID", "URINE", "LFT"] },
  { code: "STN-LAB-3", name: "Lab Bay 3", category: "STATION", specialtyOrZone: "Phlebotomy", roomLabel: "Lab Wing, Bay 3", shiftStartMinute: 480, shiftEndMinute: 1200, breakStartMinute: 780, breakEndMinute: 810, capabilities: ["CBC", "GLU", "URINE", "THYROID"] },
  { code: "STN-ECG-1", name: "ECG Suite 1", category: "STATION", specialtyOrZone: "Cardio Diagnostics", roomLabel: "Cardio Wing, Room 1", shiftStartMinute: 480, shiftEndMinute: 1200, breakStartMinute: 810, breakEndMinute: 840, capabilities: ["ECG"] },
  { code: "STN-ECG-2", name: "ECG Suite 2", category: "STATION", specialtyOrZone: "Cardio Diagnostics", roomLabel: "Cardio Wing, Room 2", shiftStartMinute: 480, shiftEndMinute: 1200, breakStartMinute: 840, breakEndMinute: 870, capabilities: ["ECG", "GLU"] },
  { code: "STN-USG-1", name: "Ultrasound 1", category: "STATION", specialtyOrZone: "Imaging", roomLabel: "Imaging Wing, Room 3", shiftStartMinute: 480, shiftEndMinute: 1200, breakStartMinute: 780, breakEndMinute: 810, capabilities: ["USG"] },
  { code: "STN-USG-2", name: "Ultrasound 2", category: "STATION", specialtyOrZone: "Imaging", roomLabel: "Imaging Wing, Room 4", shiftStartMinute: 480, shiftEndMinute: 1200, breakStartMinute: 810, breakEndMinute: 840, capabilities: ["USG", "ECG"] },
  { code: "STN-XRAY-1", name: "X-Ray Bay 1", category: "STATION", specialtyOrZone: "Radiography", roomLabel: "Radiology Wing, Room 5", shiftStartMinute: 480, shiftEndMinute: 1200, breakStartMinute: 840, breakEndMinute: 870, capabilities: ["XRAY"] },
];

const FIRST_NAMES = [
  "Aarav", "Aditi", "Akshay", "Amrita", "Anil", "Anjali", "Bhavna", "Chetan",
  "Deepak", "Divya", "Farhan", "Gauri", "Harish", "Isha", "Jatin", "Kiran",
  "Lakshmi", "Manish", "Maya", "Nikhil", "Nisha", "Omkar", "Pallavi", "Pranav",
  "Rachna", "Rahul", "Renu", "Sameer", "Sanya", "Shashi", "Sonal", "Suresh",
  "Tanvi", "Uday", "Varun", "Vidya", "Yash", "Zoya", "Gaurav", "Pooja",
];

const LAST_NAMES = [
  "Sharma", "Patel", "Reddy", "Iyer", "Gupta", "Mehta", "Malhotra", "Pillai",
  "Banerjee", "Chauhan", "Jain", "Kulkarni", "Rao", "Das", "Mishra", "Bose",
  "Saxena", "Trivedi", "Bhat", "Menon", "Thakur", "Sethi", "Varma", "Shetty",
];

export interface SeedStepSpec {
  localKey: string;
  testTypeCode: string;
  dependsOnKeys: string[];
}

export interface SeedVisitSpec {
  patientIndex: number;
  patientPublicCode: string;
  displayName: string;
  phone: string;
  visitPublicRef: string;
  type: "APPOINTMENT" | "WALK_IN";
  scheduledMinuteOfDay: number | null;
  arrivedMinuteOfDay: number;
  steps: SeedStepSpec[];
}

export interface GeneratedDataset {
  dayKey: string;
  seed: string;
  testTypes: ReadonlyArray<SeedTestType>;
  resources: ReadonlyArray<SeedResource>;
  visits: SeedVisitSpec[];
}

function pickMinuteOfDay(rng: () => number, isOpeningCohort: boolean): number {
  if (isOpeningCohort) {
    // 20 patients waiting when centre opens at 08:00 (480)
    return 480;
  }
  const u = rng();
  // Weighted heavier in the morning (08:00–11:30) to create realistic contention (>100% peak).
  if (u < 0.40) {
    return 480 + Math.floor(rng() * 210); // 08:00–11:30
  }
  if (u < 0.72) {
    return 690 + Math.floor(rng() * 210); // 11:30–15:00
  }
  return 900 + Math.floor(rng() * 270); // 15:00–19:30
}

function pickBundleSteps(rng: () => number): SeedStepSpec[] {
  const u = rng();
  // Calibrated so both STATION and DOCTOR offered demand-to-capacity stay within 80–95% full-day,
  // with individual pools (XRAY, USG, ECG, Lab) feasible while morning peak exceeds 100%.
  if (u < 0.14) {
    // Multi-test with dependency: CBC + USG -> CONSULT (~70 visits)
    return [
      { localKey: "s1", testTypeCode: "CBC", dependsOnKeys: [] },
      { localKey: "s2", testTypeCode: "USG", dependsOnKeys: [] },
      { localKey: "s3", testTypeCode: "CONSULT", dependsOnKeys: ["s1", "s2"] },
    ];
  }
  if (u < 0.30) {
    // Lab panel -> CONSULT (~80 visits)
    return [
      { localKey: "s1", testTypeCode: "CBC", dependsOnKeys: [] },
      { localKey: "s2", testTypeCode: "GLU", dependsOnKeys: [] },
      { localKey: "s3", testTypeCode: "CONSULT", dependsOnKeys: ["s1", "s2"] },
    ];
  }
  if (u < 0.43) {
    // Cardio check: ECG -> CONSULT (~65 visits)
    return [
      { localKey: "s1", testTypeCode: "ECG", dependsOnKeys: [] },
      { localKey: "s2", testTypeCode: "CONSULT", dependsOnKeys: ["s1"] },
    ];
  }
  if (u < 0.52) {
    // X-Ray + CONSULT (~45 visits)
    return [
      { localKey: "s1", testTypeCode: "XRAY", dependsOnKeys: [] },
      { localKey: "s2", testTypeCode: "CONSULT", dependsOnKeys: ["s1"] },
    ];
  }
  if (u < 0.62) {
    // Metabolic panel (station-only, ~50 visits)
    return [
      { localKey: "s1", testTypeCode: "LIPID", dependsOnKeys: [] },
      { localKey: "s2", testTypeCode: "THYROID", dependsOnKeys: [] },
      { localKey: "s3", testTypeCode: "LFT", dependsOnKeys: [] },
    ];
  }
  if (u < 0.71) {
    // Routine Urine + GLU + CONSULT (~45 visits)
    return [
      { localKey: "s1", testTypeCode: "URINE", dependsOnKeys: [] },
      { localKey: "s2", testTypeCode: "GLU", dependsOnKeys: [] },
      { localKey: "s3", testTypeCode: "CONSULT", dependsOnKeys: ["s1", "s2"] },
    ];
  }
  if (u < 0.79) {
    // Standalone lab-only blood panel (~40 visits)
    return [
      { localKey: "s1", testTypeCode: "CBC", dependsOnKeys: [] },
      { localKey: "s2", testTypeCode: "GLU", dependsOnKeys: [] },
    ];
  }
  // Standalone doctor consultation (~105 visits)
  return [{ localKey: "s1", testTypeCode: "CONSULT", dependsOnKeys: [] }];
}

export function generateDeterministicDataset(
  seed: string = SEED_STRING,
  dayKey: string = DEMO_DAY_KEY,
): GeneratedDataset {
  const rng = createSeededRng(seed);
  const usedPatientCodes = new Set<string>();
  const usedVisitRefs = new Set<string>();
  const visits: SeedVisitSpec[] = [];

  const totalVisits = 500;
  const appointmentTarget = 350;

  for (let i = 0; i < totalVisits; i += 1) {
    let patientPublicCode = makeNonSequentialCode("PT", i + 101, rng);
    while (usedPatientCodes.has(patientPublicCode)) {
      patientPublicCode = makeNonSequentialCode("PT", i + Math.floor(rng() * 10000), rng);
    }
    usedPatientCodes.add(patientPublicCode);

    let visitPublicRef = makeNonSequentialCode("V", i + 503, rng);
    while (usedVisitRefs.has(visitPublicRef)) {
      visitPublicRef = makeNonSequentialCode("V", i + Math.floor(rng() * 10000), rng);
    }
    usedVisitRefs.add(visitPublicRef);

    const first = FIRST_NAMES[Math.floor(rng() * FIRST_NAMES.length)]!;
    const last = LAST_NAMES[Math.floor(rng() * LAST_NAMES.length)]!;
    const phoneSuffix = String(10000 + ((i * 73) % 89999)).padStart(5, "0");

    // 350 APPOINTMENT (70%), 150 WALK_IN (30%) — mix opening 20 patients evenly
    const isAppointment =
      i < 20 ? i % 10 < 7 : i - 20 < appointmentTarget - 14;

    const baseMinute = pickMinuteOfDay(rng, i < 20);
    const scheduledMinuteOfDay = isAppointment ? baseMinute : null;

    // Slight realistic check-in jitter for appointments (-10m early to +6m)
    const arrivalJitter = isAppointment && i >= 20 ? Math.floor(rng() * 17) - 10 : 0;
    const arrivedMinuteOfDay = Math.max(480, Math.min(1170, baseMinute + arrivalJitter));

    visits.push({
      patientIndex: i,
      patientPublicCode,
      displayName: `${first} ${last}`,
      phone: `00000-${phoneSuffix}`, // obviously fake phone number
      visitPublicRef,
      type: isAppointment ? "APPOINTMENT" : "WALK_IN",
      scheduledMinuteOfDay,
      arrivedMinuteOfDay,
      steps: pickBundleSteps(rng),
    });
  }

  return {
    dayKey,
    seed,
    testTypes: SEED_TEST_TYPES,
    resources: SEED_RESOURCES,
    visits,
  };
}

export interface CapacityReportCategory {
  category: "STATION" | "DOCTOR";
  taskCount: number;
  totalDemandMinutes: number;
  scheduledCapacityMinutes: number;
  demandToCapacityRatio: number;
  morningWindowDemandMinutes: number;
  morningWindowCapacityMinutes: number;
  morningDemandToCapacityRatio: number;
  withinTargetRange: boolean;
}

export interface CapacityReport {
  seed: string;
  dayKey: string;
  totalPatients: number;
  totalVisits: number;
  appointmentVisits: number;
  walkInVisits: number;
  totalSteps: number;
  breaksExcludedFromCapacity: boolean;
  categories: Record<"STATION" | "DOCTOR", CapacityReportCategory>;
  perTestDemandMinutes: Record<string, { count: number; minutes: number }>;
}

function resourceAvailableMinutes(
  res: SeedResource,
  windowStart: number,
  windowEnd: number,
): number {
  const start = Math.max(res.shiftStartMinute, windowStart);
  const end = Math.min(res.shiftEndMinute, windowEnd);
  if (end <= start) return 0;
  let total = end - start;
  if (res.breakStartMinute != null && res.breakEndMinute != null) {
    const bStart = Math.max(res.breakStartMinute, start);
    const bEnd = Math.min(res.breakEndMinute, end);
    if (bEnd > bStart) total -= bEnd - bStart;
  }
  return total;
}

/**
 * Capacity sanity check required before writing the seed (PRD 9.3).
 * Planned breaks are excluded from the capacity denominator consistently across full day and peak window.
 */
export function computeCapacityReport(dataset: GeneratedDataset): CapacityReport {
  const testMap = new Map(dataset.testTypes.map((t) => [t.code, t]));
  const perTestDemandMinutes: Record<string, { count: number; minutes: number }> = {};

  let stationDemand = 0;
  let stationCount = 0;
  let stationMorningDemand = 0;
  let doctorDemand = 0;
  let doctorCount = 0;
  let doctorMorningDemand = 0;
  let totalSteps = 0;

  for (const visit of dataset.visits) {
    const inMorningWindow =
      visit.arrivedMinuteOfDay >= 480 && visit.arrivedMinuteOfDay < 690; // 08:00–11:30
    for (const step of visit.steps) {
      const test = testMap.get(step.testTypeCode)!;
      totalSteps += 1;
      const entry = perTestDemandMinutes[test.code] ?? { count: 0, minutes: 0 };
      entry.count += 1;
      entry.minutes += test.expectedDurationMinutes;
      perTestDemandMinutes[test.code] = entry;

      if (test.resourceCategory === "STATION") {
        stationDemand += test.expectedDurationMinutes;
        stationCount += 1;
        if (inMorningWindow) stationMorningDemand += test.expectedDurationMinutes;
      } else {
        doctorDemand += test.expectedDurationMinutes;
        doctorCount += 1;
        if (inMorningWindow) doctorMorningDemand += test.expectedDurationMinutes;
      }
    }
  }

  let stationCapacity = 0;
  let stationMorningCapacity = 0;
  let doctorCapacity = 0;
  let doctorMorningCapacity = 0;

  for (const res of dataset.resources) {
    const full = resourceAvailableMinutes(res, 480, 1200);
    const morning = resourceAvailableMinutes(res, 480, 690);
    if (res.category === "STATION") {
      stationCapacity += full;
      stationMorningCapacity += morning;
    } else {
      doctorCapacity += full;
      doctorMorningCapacity += morning;
    }
  }

  const r2 = (n: number) => Math.round(n * 1000) / 1000;
  const stationRatio = stationCapacity > 0 ? r2(stationDemand / stationCapacity) : 0;
  const doctorRatio = doctorCapacity > 0 ? r2(doctorDemand / doctorCapacity) : 0;

  return {
    seed: dataset.seed,
    dayKey: dataset.dayKey,
    totalPatients: dataset.visits.length,
    totalVisits: dataset.visits.length,
    appointmentVisits: dataset.visits.filter((v) => v.type === "APPOINTMENT").length,
    walkInVisits: dataset.visits.filter((v) => v.type === "WALK_IN").length,
    totalSteps,
    breaksExcludedFromCapacity: true,
    categories: {
      STATION: {
        category: "STATION",
        taskCount: stationCount,
        totalDemandMinutes: stationDemand,
        scheduledCapacityMinutes: stationCapacity,
        demandToCapacityRatio: stationRatio,
        morningWindowDemandMinutes: stationMorningDemand,
        morningWindowCapacityMinutes: stationMorningCapacity,
        morningDemandToCapacityRatio:
          stationMorningCapacity > 0
            ? r2(stationMorningDemand / stationMorningCapacity)
            : 0,
        withinTargetRange: stationRatio >= 0.8 && stationRatio <= 0.95,
      },
      DOCTOR: {
        category: "DOCTOR",
        taskCount: doctorCount,
        totalDemandMinutes: doctorDemand,
        scheduledCapacityMinutes: doctorCapacity,
        demandToCapacityRatio: doctorRatio,
        morningWindowDemandMinutes: doctorMorningDemand,
        morningWindowCapacityMinutes: doctorMorningCapacity,
        morningDemandToCapacityRatio:
          doctorMorningCapacity > 0
            ? r2(doctorMorningDemand / doctorMorningCapacity)
            : 0,
        withinTargetRange: doctorRatio >= 0.8 && doctorRatio <= 0.95,
      },
    },
    perTestDemandMinutes,
  };
}

export function minuteOfDayToDate(dayKey: string, minuteOfDay: number): Date {
  const clamped = Math.max(0, Math.min(1439, Math.floor(minuteOfDay)));
  const hour = Math.floor(clamped / 60);
  const minute = clamped % 60;
  return makeIstInstant(dayKey, hour, minute);
}
