import type {
  DecisionExplanation,
  DecisionResult,
  IneligibilityReason,
  PriorityTier,
  RankedCandidate,
} from "./types";

const TIER_LABELS: Record<PriorityTier, string> = {
  0: "Urgent (approved by staff)",
  1: "Long wait priority (90+ min)",
  2: "Standard queue",
};

const INELIGIBLE_LABELS: Record<IneligibilityReason, string> = {
  VISIT_NOT_ACTIVE: "visit not checked in yet",
  PATIENT_NOT_PRESENT: "patient not marked present",
  PATIENT_BUSY_ELSEWHERE: "patient is currently in another test or room",
  TASK_NOT_STARTABLE: "already called or completed",
  DEPENDENCY_PENDING: "waiting for an earlier test to finish",
  RESOURCE_INCOMPATIBLE: "this room does not handle this service",
  RESOURCE_OFF_SHIFT: "outside scheduled hours",
  RESOURCE_ON_BREAK: "on a scheduled break",
  RESOURCE_DELAYED: "doctor is running late",
  RESOURCE_DOWN: "room is temporarily offline",
  RESOURCE_BUSY: "currently seeing another patient",
  RESOURCE_RESERVED_CALLED: "reserved for a called patient",
  APPOINTMENT_TOO_EARLY: "appointment time has not opened yet",
  CONFLICTING_ACTIVE_ASSIGNMENT: "assigned to another room",
};

const RESOURCE_LEVEL_BLOCKERS: ReadonlyArray<IneligibilityReason> = [
  "RESOURCE_RESERVED_CALLED",
  "RESOURCE_BUSY",
  "RESOURCE_DOWN",
  "RESOURCE_DELAYED",
  "RESOURCE_ON_BREAK",
  "RESOURCE_OFF_SHIFT",
];

function describeCandidateComparison(
  winner: RankedCandidate,
  runnerUp: RankedCandidate,
): string {
  if (winner.tier < runnerUp.tier) {
    return `${winner.patientPublicCode} (${TIER_LABELS[winner.tier]}) comes before ${runnerUp.patientPublicCode} (${TIER_LABELS[runnerUp.tier]}).`;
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
    if (winner.tier === 2 && winner.score.appointmentBonusMinutes > 0 && runnerUp.score.appointmentBonusMinutes === 0) {
      return `${winner.patientPublicCode} has an on-time appointment (+${winner.score.appointmentBonusMinutes} min priority) ahead of ${runnerUp.patientPublicCode}.`;
    }
    return `${winner.patientPublicCode} has waited longer in priority order (${Math.round(winnerScore)} min) than ${runnerUp.patientPublicCode} (${Math.round(runnerScore)} min).`;
  }

  if (winner.checkedInAtMs < runnerUp.checkedInAtMs) {
    return `Both are tied on priority; ${winner.patientPublicCode} checked in earlier than ${runnerUp.patientPublicCode}.`;
  }

  if (
    (winner.appointmentAtMs ?? Number.POSITIVE_INFINITY) <
    (runnerUp.appointmentAtMs ?? Number.POSITIVE_INFINITY)
  ) {
    return `Both checked in together; ${winner.patientPublicCode} has an earlier appointment time than ${runnerUp.patientPublicCode}.`;
  }

  return `Equal priority and arrival time; ordered consistently ahead of ${runnerUp.patientPublicCode}.`;
}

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
    const dedupedResourceBlockers = activeResourceBlockers.includes(
      "RESOURCE_RESERVED_CALLED",
    )
      ? activeResourceBlockers.filter((r) => r !== "RESOURCE_BUSY")
      : activeResourceBlockers;

    if (dedupedResourceBlockers.length > 0) {
      const primary = dedupedResourceBlockers[0]!;
      const secondaryNotes: Record<string, string> = {
        RESOURCE_RESERVED_CALLED:
          "Start the visit when the patient walks in, or wait for the 10-minute call window to finish.",
        RESOURCE_BUSY:
          "Finish the current visit before calling the next patient.",
        RESOURCE_DOWN:
          "New patients cannot be sent here while offline. Check Doctors & Rooms to move waiting patients.",
        RESOURCE_DELAYED:
          "New patients cannot be sent here until the doctor arrives. You can move waiting patients to another free doctor.",
        RESOURCE_ON_BREAK:
          "Calling resumes automatically when the break ends.",
        RESOURCE_OFF_SHIFT:
          "This room or doctor is outside working hours.",
      };
      return {
        headline: `No eligible patient for ${decision.resourceName}`,
        summary: `${decision.resourceName} cannot take a new patient right now — it is ${INELIGIBLE_LABELS[primary]}.`,
        eligibilityChecksPassed: [],
        factorLines: dedupedResourceBlockers.map(
          (reason) => secondaryNotes[reason] ?? INELIGIBLE_LABELS[reason],
        ),
        runnerUpComparison: null,
      };
    }

    const reasonsText =
      decision.noEligibleReasons.length > 0
        ? decision.noEligibleReasons
            .slice(0, 3)
            .map((r) => INELIGIBLE_LABELS[r])
            .join(", ")
        : "no matching patients are waiting right now";

    return {
      headline: `No eligible patient for ${decision.resourceName}`,
      summary: `No patient is ready for ${decision.resourceName} right now (${reasonsText}).`,
      eligibilityChecksPassed: [],
      factorLines: decision.noEligibleReasons.slice(0, 4).map(
        (reason) =>
          `${INELIGIBLE_LABELS[reason].replace(/^./, (c) => c.toUpperCase())}`,
      ),
      runnerUpComparison: null,
    };
  }

  const sel = decision.selected;
  const factorLines: string[] = [
    `${TIER_LABELS[sel.tier]}`,
    `Waiting time: ${Math.round(sel.score.baseEligibleWaitMinutes)} min`,
  ];

  if (sel.score.retainedCreditMinutes > 0) {
    factorLines.push(
      `Returning patient wait credit: +${Math.round(sel.score.retainedCreditMinutes)} min`,
    );
  }
  if (sel.score.displacementCreditMinutes > 0) {
    factorLines.push(
      `Extra fairness credit (moved back earlier): +${Math.round(sel.score.displacementCreditMinutes)} min`,
    );
  }
  if (sel.tier === 2 && sel.score.appointmentBonusMinutes > 0) {
    factorLines.push(
      `On-time appointment boost: +${Math.round(sel.score.appointmentBonusMinutes)} min`,
    );
  }
  if (sel.score.isLateAppointment) {
    factorLines.push(
      "Arrived after grace time — treated fairly as a walk-in from check-in",
    );
  }
  if (sel.score.agingFlag) {
    factorLines.push("Has been waiting 45+ minutes — flagged for attention");
  }

  const eligibilityChecksPassed = [
    "Checked in and present at the clinic",
    "Not currently in another room or test",
    "All earlier required tests are done",
    `${decision.resourceName} is free and handles ${sel.testTypeName}`,
  ];

  const runnerUp = decision.rankedCandidates[1] ?? null;
  const runnerUpComparison = runnerUp
    ? describeCandidateComparison(sel, runnerUp)
    : "Only patient currently ready for this room.";

  return {
    headline: `Next up: ${sel.patientPublicCode} for ${sel.testTypeName}`,
    summary: `${TIER_LABELS[sel.tier]} · ${Math.round(sel.score.baseEligibleWaitMinutes)} min waiting${sel.tier === 2 && sel.score.appointmentBonusMinutes > 0 ? ` + ${Math.round(sel.score.appointmentBonusMinutes)} min on-time appointment boost` : ""}.`,
    eligibilityChecksPassed,
    factorLines,
    runnerUpComparison,
  };
}
