import { z } from "zod";

/**
 * Typed, Zod-validated scheduling policy.
 * All queue thresholds, bonuses, credits, and ETA parameters live here so
 * nothing is hardcoded inside engine logic.
 *
 * NOTE: These defaults are fictional demo product assumptions, not clinical standards.
 */
export const schedulingPolicySchema = z
  .object({
    policyVersion: z.string().min(1),
    earlyAppointmentWindowMinutes: z.number().int().min(0).max(180),
    appointmentGraceMinutes: z.number().int().min(0).max(120),
    appointmentBonusMinutes: z.number().min(0).max(240),
    walkInAgingFlagMinutes: z.number().int().min(5).max(360),
    prolongedWaitTierMinutes: z.number().int().min(15).max(480),
    noShowHoldMinutes: z.number().int().min(1).max(60),
    noShowRetainedCreditRatio: z.number().min(0).max(1),
    noShowRetainedCreditCapMinutes: z.number().min(0).max(180),
    displacementCreditPerEventMinutes: z.number().min(0).max(60),
    displacementCreditCapMinutes: z.number().min(0).max(180),
    rollingDurationWindow: z.number().int().min(1).max(50),
    rollingDurationMinSamples: z.number().int().min(1).max(50),
    etaMinBufferMinutes: z.number().min(0).max(60),
    etaBufferRatio: z.number().min(0).max(2),
    etaLimitedHistoryBufferRatio: z.number().min(0).max(2),
    etaRoundingMinutes: z.number().int().min(1).max(30),
    etaMinRemainingMinutes: z.number().min(0).max(60),
  })
  .strict()
  .refine(
    (p) => p.rollingDurationMinSamples <= p.rollingDurationWindow,
    "rollingDurationMinSamples must be <= rollingDurationWindow",
  );

export type SchedulingPolicy = z.infer<typeof schedulingPolicySchema>;

export const DEFAULT_POLICY_VERSION = "v1.0.0";

export const DEFAULT_SCHEDULING_POLICY: SchedulingPolicy =
  schedulingPolicySchema.parse({
    policyVersion: DEFAULT_POLICY_VERSION,
    earlyAppointmentWindowMinutes: 15,
    appointmentGraceMinutes: 15,
    appointmentBonusMinutes: 20,
    walkInAgingFlagMinutes: 45,
    prolongedWaitTierMinutes: 90,
    noShowHoldMinutes: 10,
    noShowRetainedCreditRatio: 0.5,
    noShowRetainedCreditCapMinutes: 30,
    displacementCreditPerEventMinutes: 5,
    displacementCreditCapMinutes: 15,
    rollingDurationWindow: 5,
    rollingDurationMinSamples: 3,
    etaMinBufferMinutes: 5,
    etaBufferRatio: 0.25,
    etaLimitedHistoryBufferRatio: 0.4,
    etaRoundingMinutes: 5,
    etaMinRemainingMinutes: 5,
  });

export function mergePolicyOverrides(
  overrides?: Partial<SchedulingPolicy>,
): SchedulingPolicy {
  if (!overrides) return DEFAULT_SCHEDULING_POLICY;
  return schedulingPolicySchema.parse({
    ...DEFAULT_SCHEDULING_POLICY,
    ...overrides,
  });
}

/**
 * Deterministic short hash of policy contents for DecisionSnapshot auditability.
 * Implemented purely without node:crypto so the engine stays completely runtime-agnostic.
 */
export function computePolicyHash(policy: SchedulingPolicy): string {
  const keys = Object.keys(policy).sort() as Array<keyof SchedulingPolicy>;
  const canonical = JSON.stringify(
    Object.fromEntries(keys.map((key) => [key, policy[key]])),
  );
  // FNV-1a 32-bit deterministic hash formatted as 8 hex chars
  let hash = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i += 1) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}
