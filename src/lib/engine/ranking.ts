import type { SchedulingPolicy } from "./policy";
import type {
  EligibilityCheckResult,
  EngineTask,
  PriorityTier,
  RankedCandidate,
  RankingRuleContext,
  ReasonCode,
  ScoreBreakdown,
} from "./types";

const MS_PER_MINUTE = 60_000;

export function calculateWaitMinutes(
  eligibleSinceMs: number,
  nowMs: number,
): number {
  return Math.max(0, (nowMs - eligibleSinceMs) / MS_PER_MINUTE);
}

/**
 * Modular score builder rules — adding a new scoring rule is a localized change here + one test.
 */
export interface ScoreRuleResult {
  tierOverride?: PriorityTier;
  appointmentBonusDelta?: number;
  agingFlag?: boolean;
  reasonCodes: ReasonCode[];
}

export type RankingRule = (
  ctx: RankingRuleContext,
  partial: { effectiveWaitMinutes: number },
) => ScoreRuleResult;

const urgentTierRule: RankingRule = (ctx) => {
  if (!ctx.task.urgent) return { reasonCodes: [] };
  return {
    tierOverride: 0,
    reasonCodes: ["URGENT_STAFF_DESIGNATED"],
  };
};

const prolongedWaitTierRule: RankingRule = (ctx, partial) => {
  if (partial.effectiveWaitMinutes >= ctx.policy.prolongedWaitTierMinutes) {
    return {
      tierOverride: 1,
      reasonCodes: ["PROLONGED_WAIT_ESCALATED"],
    };
  }
  return { reasonCodes: [] };
};

const walkInAgingFlagRule: RankingRule = (ctx, partial) => {
  if (
    (ctx.task.visitType === "WALK_IN" || ctx.eligibility.isLateAppointment) &&
    partial.effectiveWaitMinutes >= ctx.policy.walkInAgingFlagMinutes
  ) {
    return {
      agingFlag: true,
      reasonCodes: ["WALK_IN_AGING_FLAG"],
    };
  }
  return { reasonCodes: [] };
};

const appointmentWindowBonusRule: RankingRule = (ctx) => {
  if (ctx.task.earlyFitApproved && !ctx.eligibility.inAppointmentWindow) {
    return {
      appointmentBonusDelta: 0,
      reasonCodes: ["APPOINTMENT_EARLY_FIT"],
    };
  }
  if (ctx.eligibility.isLateAppointment) {
    return {
      appointmentBonusDelta: 0,
      reasonCodes: ["APPOINTMENT_CONVERTED_LATE"],
    };
  }
  if (ctx.eligibility.inAppointmentWindow && !ctx.task.earlyFitApproved) {
    return {
      appointmentBonusDelta: ctx.policy.appointmentBonusMinutes,
      reasonCodes: ["APPOINTMENT_IN_WINDOW"],
    };
  }
  if (ctx.eligibility.inAppointmentWindow && ctx.task.earlyFitApproved) {
    return {
      appointmentBonusDelta: ctx.policy.appointmentBonusMinutes,
      reasonCodes: ["APPOINTMENT_EARLY_FIT", "APPOINTMENT_IN_WINDOW"],
    };
  }
  return { reasonCodes: [] };
};

const RANKING_RULES: ReadonlyArray<RankingRule> = [
  urgentTierRule,
  prolongedWaitTierRule,
  walkInAgingFlagRule,
  appointmentWindowBonusRule,
];

export function scoreEligibleTask(
  task: EngineTask,
  eligibility: EligibilityCheckResult,
  nowMs: number,
  policy: SchedulingPolicy,
): RankedCandidate {
  const baseEligibleWaitMinutes = roundTwo(
    calculateWaitMinutes(eligibility.effectiveEligibleSinceMs, nowMs),
  );
  const retainedCreditMinutes = roundTwo(
    Math.min(Math.max(0, task.retainedCreditMinutes), policy.noShowRetainedCreditCapMinutes),
  );
  const displacementCreditMinutes = roundTwo(
    Math.min(
      Math.max(0, task.displacementCreditMinutes),
      policy.displacementCreditCapMinutes,
    ),
  );
  const effectiveWaitMinutes = roundTwo(
    baseEligibleWaitMinutes + retainedCreditMinutes + displacementCreditMinutes,
  );

  const ctx: RankingRuleContext = { task, nowMs, policy, eligibility };
  let tier: PriorityTier = 2;
  let appointmentBonusMinutes = 0;
  let agingFlag = false;
  const reasonCodes: ReasonCode[] = [];

  for (const rule of RANKING_RULES) {
    const out = rule(ctx, { effectiveWaitMinutes });
    if (out.tierOverride !== undefined && out.tierOverride < tier) {
      tier = out.tierOverride;
    }
    if (out.appointmentBonusDelta !== undefined) {
      appointmentBonusMinutes += out.appointmentBonusDelta;
    }
    if (out.agingFlag) {
      agingFlag = true;
    }
    for (const code of out.reasonCodes) {
      if (!reasonCodes.includes(code)) {
        reasonCodes.push(code);
      }
    }
  }

  if (retainedCreditMinutes > 0) {
    reasonCodes.push("REQUEUE_CREDIT_APPLIED");
  }
  if (displacementCreditMinutes > 0) {
    reasonCodes.push("DISPLACEMENT_CREDIT_APPLIED");
  }

  // Tier 0 and Tier 1 order strictly by effectiveWait (appointment bonus does not distort them).
  const totalScoreMinutes = roundTwo(
    tier === 2
      ? effectiveWaitMinutes + appointmentBonusMinutes
      : effectiveWaitMinutes,
  );

  const score: ScoreBreakdown = {
    baseEligibleWaitMinutes,
    retainedCreditMinutes,
    displacementCreditMinutes,
    effectiveWaitMinutes,
    appointmentBonusMinutes: tier === 2 ? roundTwo(appointmentBonusMinutes) : 0,
    totalScoreMinutes,
    agingFlag,
    isLateAppointment: eligibility.isLateAppointment,
    isEarlyAppointment: eligibility.isEarlyAppointment,
  };

  return {
    taskId: task.id,
    visitId: task.visitId,
    visitPublicRef: task.visitPublicRef,
    patientPublicCode: task.patientPublicCode,
    testTypeCode: task.testTypeCode,
    testTypeName: task.testTypeName,
    visitType: task.visitType,
    tier,
    score,
    reasonCodes,
    checkedInAtMs: task.checkedInAtMs ?? eligibility.effectiveEligibleSinceMs,
    appointmentAtMs: task.appointmentAtMs ?? null,
    eligibleSinceMs: eligibility.effectiveEligibleSinceMs,
  };
}

/**
 * Deterministic comparator shared by pickNext and calculateEtaRange.
 * Negative return value means `a` ranks ahead of `b`.
 */
export function compareRankedCandidates(
  a: RankedCandidate,
  b: RankedCandidate,
): number {
  if (a.tier !== b.tier) return a.tier - b.tier;

  // Within Tier 0 & Tier 1 order by longest effectiveWait; within Tier 2 by totalScoreMinutes.
  const aPrimary = a.tier === 2 ? a.score.totalScoreMinutes : a.score.effectiveWaitMinutes;
  const bPrimary = b.tier === 2 ? b.score.totalScoreMinutes : b.score.effectiveWaitMinutes;
  if (aPrimary !== bPrimary) return bPrimary - aPrimary;

  if (a.checkedInAtMs !== b.checkedInAtMs) {
    return a.checkedInAtMs - b.checkedInAtMs;
  }

  const aAppt = a.appointmentAtMs ?? Number.POSITIVE_INFINITY;
  const bAppt = b.appointmentAtMs ?? Number.POSITIVE_INFINITY;
  if (aAppt !== bAppt) {
    return aAppt - bAppt;
  }

  return a.taskId.localeCompare(b.taskId);
}

/**
 * Operational FIFO baseline comparator (used only by the comparative simulator in PRD 10.2).
 * Still respects hard eligibility, compatibility, dependencies, patient exclusivity, and urgency.
 */
export function compareFifoCandidates(
  a: RankedCandidate,
  b: RankedCandidate,
): number {
  const aUrgent = a.tier === 0 ? 0 : 1;
  const bUrgent = b.tier === 0 ? 0 : 1;
  if (aUrgent !== bUrgent) return aUrgent - bUrgent;

  if (a.eligibleSinceMs !== b.eligibleSinceMs) {
    return a.eligibleSinceMs - b.eligibleSinceMs;
  }
  if (a.checkedInAtMs !== b.checkedInAtMs) {
    return a.checkedInAtMs - b.checkedInAtMs;
  }
  return a.taskId.localeCompare(b.taskId);
}

export function rankEligibleTasks(
  eligibleEntries: ReadonlyArray<{
    task: EngineTask;
    eligibility: EligibilityCheckResult;
  }>,
  nowMs: number,
  policy: SchedulingPolicy,
): RankedCandidate[] {
  const scored = eligibleEntries.map(({ task, eligibility }) =>
    scoreEligibleTask(task, eligibility, nowMs, policy),
  );
  scored.sort(compareRankedCandidates);

  // Annotate why the winning candidate prevailed over the runner-up (derived strictly from comparison).
  if (scored.length >= 2) {
    const first = scored[0]!;
    const second = scored[1]!;
    if (first.tier === second.tier) {
      const aPrimary =
        first.tier === 2
          ? first.score.totalScoreMinutes
          : first.score.effectiveWaitMinutes;
      const bPrimary =
        second.tier === 2
          ? second.score.totalScoreMinutes
          : second.score.effectiveWaitMinutes;
      if (aPrimary > bPrimary) {
        if (!first.reasonCodes.includes("LONGEST_EFFECTIVE_WAIT")) {
          first.reasonCodes.push("LONGEST_EFFECTIVE_WAIT");
        }
      } else if (first.checkedInAtMs < second.checkedInAtMs) {
        first.reasonCodes.push("TIE_EARLIER_CHECKIN");
      } else if (
        (first.appointmentAtMs ?? Number.POSITIVE_INFINITY) <
        (second.appointmentAtMs ?? Number.POSITIVE_INFINITY)
      ) {
        first.reasonCodes.push("TIE_EARLIER_APPOINTMENT");
      } else {
        first.reasonCodes.push("TIE_STABLE_ID");
      }
    }
  }

  return scored;
}

export function computeNoShowRetainedCredit(
  priorEligibleWaitMinutes: number,
  policy: SchedulingPolicy,
): number {
  const raw = Math.max(0, priorEligibleWaitMinutes) * policy.noShowRetainedCreditRatio;
  return roundTwo(Math.min(raw, policy.noShowRetainedCreditCapMinutes));
}

export function computeNextDisplacementCredit(
  existingDisplacementCreditMinutes: number,
  policy: SchedulingPolicy,
): number {
  const next =
    Math.max(0, existingDisplacementCreditMinutes) +
    policy.displacementCreditPerEventMinutes;
  return roundTwo(Math.min(next, policy.displacementCreditCapMinutes));
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}
