import type {
  DecisionExplanation,
  DecisionResult,
  IneligibilityReason,
  PriorityTier,
  RankedCandidate,
} from "./types";

const TIER_LABELS: Record<PriorityTier, string> = {
  0: "Tier 0 — Staff-designated urgent",
  1: "Tier 1 — Prolonged wait escalation",
  2: "Tier 2 — Standard priority score",
};

const INELIGIBLE_LABELS: Record<IneligibilityReason, string> = {
  VISIT_NOT_ACTIVE: "visit not checked in or already closed",
  PATIENT_NOT_PRESENT: "patient not marked present",
  PATIENT_BUSY_ELSEWHERE: "patient currently called or in another service",
  TASK_NOT_STARTABLE: "task already active or closed",
  DEPENDENCY_PENDING: "prerequisite test incomplete",
  RESOURCE_INCOMPATIBLE: "resource does not support requested service",
  RESOURCE_OFF_SHIFT: "resource is off shift",
  RESOURCE_ON_BREAK: "resource is on planned break",
  RESOURCE_DELAYED: "doctor is delayed",
  RESOURCE_DOWN: "station is offline/outage",
  RESOURCE_BUSY: "resource is busy with another patient",
  RESOURCE_RESERVED_CALLED: "resource is reserved for a called patient",
  APPOINTMENT_TOO_EARLY: "appointment outside early arrival window",
  CONFLICTING_ACTIVE_ASSIGNMENT: "task assigned to a different active resource",
};

function describeCandidateComparison(
  winner: RankedCandidate,
  runnerUp: RankedCandidate,
): string {
  if (winner.tier < runnerUp.tier) {
    return `${winner.patientPublicCode} (${TIER_LABELS[winner.tier]}) outranked ${runnerUp.patientPublicCode} (${TIER_LABELS[runnerUp.tier]}).`;
  }

  const winnerScore =
    winner.tier === 2
      ? winner.score.totalScoreMinutes
      : winner.score.effectiveWaitMinutes;
  const runnerScore =
    runnerUp.tier === 2
      ? runnerUp.score.totalScoreMinutes
      : runnerUp.score.effectiveWaitMinutes;

  if (winnerScore > runnerScore) {
    const label = winner.tier === 2 ? "score" : "effective wait";
    return `${winner.patientPublicCode} had a higher ${label} (${winnerScore.toFixed(1)} min) than ${runnerUp.patientPublicCode} (${runnerScore.toFixed(1)} min).`;
  }

  if (winner.checkedInAtMs < runnerUp.checkedInAtMs) {
    return `Tied on score (${winnerScore.toFixed(1)} min); ${winner.patientPublicCode} checked in earlier than ${runnerUp.patientPublicCode}.`;
  }

  if (
    (winner.appointmentAtMs ?? Number.POSITIVE_INFINITY) <
    (runnerUp.appointmentAtMs ?? Number.POSITIVE_INFINITY)
  ) {
    return `Tied on score and check-in; ${winner.patientPublicCode} had an earlier appointment slot than ${runnerUp.patientPublicCode}.`;
  }

  return `Tied across wait and timestamps; deterministic task ID broke the tie ahead of ${runnerUp.patientPublicCode}.`;
}

const RESOURCE_LEVEL_BLOCKERS: ReadonlyArray<IneligibilityReason> = [
  "RESOURCE_RESERVED_CALLED",
  "RESOURCE_BUSY",
  "RESOURCE_DOWN",
  "RESOURCE_DELAYED",
  "RESOURCE_ON_BREAK",
  "RESOURCE_OFF_SHIFT",
];

/**
 * Generates plain-language explanations strictly derived from the structured decision fields.
 */
export function explainDecision(
  decision: Omit<DecisionResult, "explanation">,
): DecisionExplanation {
  if (!decision.selected) {
    const activeResourceBlockers = RESOURCE_LEVEL_BLOCKERS.filter((r) =>
      decision.noEligibleReasons.includes(r),
    );
    // Avoid showing redundant "busy" alongside "reserved for a called patient".
    const dedupedResourceBlockers = activeResourceBlockers.includes(
      "RESOURCE_RESERVED_CALLED",
    )
      ? activeResourceBlockers.filter((r) => r !== "RESOURCE_BUSY")
      : activeResourceBlockers;

    if (dedupedResourceBlockers.length > 0) {
      const primary = dedupedResourceBlockers[0]!;
      const secondaryNotes: Record<string, string> = {
        RESOURCE_RESERVED_CALLED:
          "Start the service when the patient arrives, or wait for the 10-minute operational no-show hold to expire.",
        RESOURCE_BUSY:
          "Complete the active service before recommending the next patient.",
        RESOURCE_DOWN:
          "No new assignments allowed while offline. Review compatible rerouting in Doctors & Stations.",
        RESOURCE_DELAYED:
          "No new assignments allowed until the doctor returns. Review compatible rerouting if needed.",
        RESOURCE_ON_BREAK:
          "New assignments resume automatically when the planned break ends.",
        RESOURCE_OFF_SHIFT:
          "Resource is outside its scheduled operating shift.",
      };
      return {
        headline: `No eligible patient for ${decision.resourceName}`,
        summary: `${decision.resourceName} (${decision.resourceCode}) cannot accept a new patient right now because ${INELIGIBLE_LABELS[primary]}.`,
        eligibilityChecksPassed: [],
        factorLines: dedupedResourceBlockers.map(
          (reason) =>
            `${INELIGIBLE_LABELS[reason].replace(/^./, (c) => c.toUpperCase())}. ${secondaryNotes[reason] ?? ""}`.trim(),
        ),
        runnerUpComparison: null,
      };
    }

    const reasonsText =
      decision.noEligibleReasons.length > 0
        ? decision.noEligibleReasons
            .slice(0, 3)
            .map((r) => INELIGIBLE_LABELS[r])
            .join("; ")
        : "no waiting tasks match this resource";

    return {
      headline: `No eligible patient for ${decision.resourceName}`,
      summary: `FlowDesk did not recommend anyone for ${decision.resourceCode} (${reasonsText}).`,
      eligibilityChecksPassed: [],
      factorLines: decision.noEligibleReasons.slice(0, 5).map(
        (reason) =>
          `Blocked by: ${INELIGIBLE_LABELS[reason]} (${decision.ineligibleCounts[reason] ?? 0} task(s))`,
      ),
      runnerUpComparison: null,
    };
  }

  const sel = decision.selected;
  const factorLines: string[] = [
    `Priority tier: ${TIER_LABELS[sel.tier]}`,
    `Eligible wait: ${sel.score.baseEligibleWaitMinutes.toFixed(1)} min`,
  ];

  if (sel.score.retainedCreditMinutes > 0) {
    factorLines.push(
      `Retained no-show requeue credit: +${sel.score.retainedCreditMinutes.toFixed(1)} min`,
    );
  }
  if (sel.score.displacementCreditMinutes > 0) {
    factorLines.push(
      `Urgent displacement fairness credit: +${sel.score.displacementCreditMinutes.toFixed(1)} min`,
    );
  }
  if (sel.tier === 2 && sel.score.appointmentBonusMinutes > 0) {
    factorLines.push(
      `On-time appointment bonus: +${sel.score.appointmentBonusMinutes.toFixed(1)} min`,
    );
  }
  if (sel.score.isLateAppointment) {
    factorLines.push(
      "Appointment arrived past grace window; ranked as walk-in from actual check-in",
    );
  }
  if (sel.score.agingFlag) {
    factorLines.push("Walk-in aging flag active (prolonged waiting watch)");
  }
  if (sel.tier === 2) {
    factorLines.push(`Total ranking score: ${sel.score.totalScoreMinutes.toFixed(1)} min`);
  } else {
    factorLines.push(`Effective wait: ${sel.score.effectiveWaitMinutes.toFixed(1)} min`);
  }

  const eligibilityChecksPassed = [
    "Visit is checked in and active",
    "Patient is present and not active in another room",
    "All prerequisite dependencies are complete",
    `${decision.resourceName} (${decision.resourceCode}) is compatible and available`,
  ];

  const runnerUp = decision.rankedCandidates[1] ?? null;
  const runnerUpComparison = runnerUp
    ? describeCandidateComparison(sel, runnerUp)
    : "Only eligible candidate for this resource.";

  return {
    headline: `Recommend ${sel.patientPublicCode} for ${sel.testTypeName} at ${decision.resourceName}`,
    summary: `Selected in ${TIER_LABELS[sel.tier]} with ${sel.tier === 2 ? `${sel.score.totalScoreMinutes.toFixed(1)} min total score` : `${sel.score.effectiveWaitMinutes.toFixed(1)} min effective wait`}.`,
    eligibilityChecksPassed,
    factorLines,
    runnerUpComparison,
  };
}
