import { computePolicyHash, type SchedulingPolicy } from "./policy";
import { getEligibleTasks } from "./eligibility";
import { explainDecision } from "./explain";
import { rankEligibleTasks } from "./ranking";
import type { DecisionResult, EngineResource, EngineTask } from "./types";

export * from "./types";
export * from "./policy";
export {
  areDependenciesComplete,
  canApplyEarlyFit,
  checkResourceAvailability,
  evaluateAppointmentTiming,
  evaluateTaskEligibility,
  getBusyPatientIds,
  getEligibleTasks,
  isResourceCompatible,
} from "./eligibility";
export {
  calculateWaitMinutes,
  compareFifoCandidates,
  compareRankedCandidates,
  computeNextDisplacementCredit,
  computeNoShowRetainedCredit,
  rankEligibleTasks,
  scoreEligibleTask,
} from "./ranking";
export { explainDecision } from "./explain";
export {
  calculateEtaRange,
  computeResourceAvailableAtMs,
  formatEtaDisplay,
  resolveDurationEstimate,
} from "./eta";
export { recommendPatientOrder } from "./routing";
export { reconcileState } from "./reconcile";
export {
  runQueueSimulation,
  type SimulatorDisruption,
  type SimulatorFixture,
  type SimulatorMetricsSummary,
  type SimulatorPolicyKind,
  type SimulatorRunOutput,
  type SimulatorTaskInput,
  type SimulatorTaskOutcome,
} from "./simulator";

/**
 * Primary decision entry point:
 * Stage A (Eligibility filtering) -> Stage B (Tiered priority ranking) -> Explanation.
 * Pure, deterministic, zero clock/env/DB access.
 */
export function pickNext(
  resource: EngineResource,
  allTasks: ReadonlyArray<EngineTask>,
  nowMs: number,
  policy: SchedulingPolicy,
): DecisionResult {
  const { eligibleTasks, ineligibleCounts, noEligibleReasons } = getEligibleTasks(
    resource,
    allTasks,
    nowMs,
    policy,
  );
  const rankedCandidates = rankEligibleTasks(eligibleTasks, nowMs, policy);
  const selected = rankedCandidates[0] ?? null;

  const baseDecision: Omit<DecisionResult, "explanation"> = {
    resourceId: resource.id,
    resourceCode: resource.code,
    resourceName: resource.name,
    nowMs,
    policyVersion: policy.policyVersion,
    policyHash: computePolicyHash(policy),
    selected,
    rankedCandidates,
    ineligibleCounts,
    noEligibleReasons,
  };

  return {
    ...baseDecision,
    explanation: explainDecision(baseDecision),
  };
}
