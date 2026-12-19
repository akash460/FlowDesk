import type { SchedulingPolicy } from "./policy";

export type EngineVisitType = "APPOINTMENT" | "WALK_IN";

export type EngineVisitStatus =
  | "REGISTERED"
  | "CHECKED_IN"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";

export type EngineStepStatus =
  | "BLOCKED"
  | "WAITING"
  | "READY"
  | "CALLED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "NO_SHOW"
  | "CANCELLED"
  | "SKIPPED";

export type EngineResourceCategory = "STATION" | "DOCTOR";

export type EngineResourceStatus =
  | "AVAILABLE"
  | "BUSY"
  | "DELAYED"
  | "DOWN"
  | "OFF_SHIFT";

export interface EngineResource {
  id: string;
  code: string;
  name: string;
  category: EngineResourceCategory;
  roomLabel: string;
  capabilityTestTypeIds: ReadonlyArray<string>;
  status: EngineResourceStatus;
  shiftStartMs: number;
  shiftEndMs: number;
  breakStartMs?: number | null;
  breakEndMs?: number | null;
  unavailableUntilMs?: number | null;
  unavailableReason?: string | null;
  activeTaskId?: string | null;
  activeTaskTestTypeId?: string | null;
  activeTaskStartedAtMs?: number | null;
  /** True when the resource holds a CALLED reservation waiting for patient arrival */
  reservedByCalledTaskId?: string | null;
  /** Version number for optimistic concurrency metadata */
  version?: number;
}

export interface EngineTask {
  id: string;
  visitId: string;
  patientId: string;
  patientPublicCode: string;
  visitPublicRef: string;
  visitType: EngineVisitType;
  visitStatus: EngineVisitStatus;
  patientPresent: boolean;
  testTypeId: string;
  testTypeCode: string;
  testTypeName: string;
  requiredCategory: EngineResourceCategory;
  expectedDurationMinutes: number;
  status: EngineStepStatus;
  urgent: boolean;
  urgentReason?: string | null;
  urgentAtMs?: number | null;
  appointmentAtMs?: number | null;
  arrivedAtMs?: number | null;
  checkedInAtMs?: number | null;
  convertedToWalkInAtMs?: number | null;
  eligibleSinceMs?: number | null;
  calledAtMs?: number | null;
  noShowHoldExpiresAtMs?: number | null;
  startedAtMs?: number | null;
  completedAtMs?: number | null;
  assignedResourceId?: string | null;
  retainedCreditMinutes: number;
  displacementCreditMinutes: number;
  requeueCount: number;
  lastRequeuedAtMs?: number | null;
  earlyFitApproved?: boolean;
  dependencyStepIds: ReadonlyArray<string>;
  completedDependencyStepIds: ReadonlyArray<string>;
  /** Status map of predecessor tasks when computing ETA across chained dependencies */
  dependencyStatuses?: Readonly<Record<string, EngineStepStatus>>;
}

export type IneligibilityReason =
  | "VISIT_NOT_ACTIVE"
  | "PATIENT_NOT_PRESENT"
  | "PATIENT_BUSY_ELSEWHERE"
  | "TASK_NOT_STARTABLE"
  | "DEPENDENCY_PENDING"
  | "RESOURCE_INCOMPATIBLE"
  | "RESOURCE_OFF_SHIFT"
  | "RESOURCE_ON_BREAK"
  | "RESOURCE_DELAYED"
  | "RESOURCE_DOWN"
  | "RESOURCE_BUSY"
  | "RESOURCE_RESERVED_CALLED"
  | "APPOINTMENT_TOO_EARLY"
  | "CONFLICTING_ACTIVE_ASSIGNMENT";

export type PriorityTier = 0 | 1 | 2;

export type ReasonCode =
  | "URGENT_STAFF_DESIGNATED"
  | "PROLONGED_WAIT_ESCALATED"
  | "APPOINTMENT_IN_WINDOW"
  | "APPOINTMENT_CONVERTED_LATE"
  | "APPOINTMENT_EARLY_FIT"
  | "WALK_IN_AGING_FLAG"
  | "REQUEUE_CREDIT_APPLIED"
  | "DISPLACEMENT_CREDIT_APPLIED"
  | "LONGEST_EFFECTIVE_WAIT"
  | "TIE_EARLIER_CHECKIN"
  | "TIE_EARLIER_APPOINTMENT"
  | "TIE_STABLE_ID";

export interface ScoreBreakdown {
  baseEligibleWaitMinutes: number;
  retainedCreditMinutes: number;
  displacementCreditMinutes: number;
  effectiveWaitMinutes: number;
  appointmentBonusMinutes: number;
  totalScoreMinutes: number;
  agingFlag: boolean;
  isLateAppointment: boolean;
  isEarlyAppointment: boolean;
}

export interface RankedCandidate {
  taskId: string;
  visitId: string;
  visitPublicRef: string;
  patientPublicCode: string;
  testTypeCode: string;
  testTypeName: string;
  visitType: EngineVisitType;
  tier: PriorityTier;
  score: ScoreBreakdown;
  reasonCodes: ReasonCode[];
  checkedInAtMs: number;
  appointmentAtMs: number | null;
  eligibleSinceMs: number;
}

export interface DecisionExplanation {
  headline: string;
  summary: string;
  eligibilityChecksPassed: string[];
  factorLines: string[];
  runnerUpComparison: string | null;
}

export interface DecisionResult {
  resourceId: string;
  resourceCode: string;
  resourceName: string;
  nowMs: number;
  policyVersion: string;
  policyHash: string;
  selected: RankedCandidate | null;
  rankedCandidates: RankedCandidate[];
  ineligibleCounts: Partial<Record<IneligibilityReason, number>>;
  noEligibleReasons: IneligibilityReason[];
  explanation: DecisionExplanation;
}

export interface EligibilityCheckResult {
  eligible: boolean;
  reasons: IneligibilityReason[];
  isLateAppointment: boolean;
  isEarlyAppointment: boolean;
  inAppointmentWindow: boolean;
  effectiveEligibleSinceMs: number;
}

export interface DurationStatsMap {
  /** Recent completed task durations (most recent last or any order, capped by rollingDurationWindow) */
  [testTypeId: string]: ReadonlyArray<number>;
}

export type EtaUnavailableReason =
  | "RESOURCE_UNAVAILABLE"
  | "DEPENDENCY_ETA_UNAVAILABLE";

export type EtaRangeResult =
  | {
      unavailable: true;
      reason: EtaUnavailableReason;
      displayText: string;
      limitedHistory: boolean;
    }
  | {
      unavailable: false;
      expectedWaitMinutes: number;
      bufferMinutes: number;
      lowerMinutes: number;
      upperMinutes: number;
      estimatedStartMs: number;
      estimatedFinishMs: number;
      limitedHistory: boolean;
      sampleCount: number;
      displayText: string;
    };

export interface RoutedTaskRecommendation {
  taskId: string;
  testTypeId: string;
  testTypeCode: string;
  testTypeName: string;
  compatibleResourceCount: number;
  estimatedWaitToStartMinutes: number;
  expectedDurationMinutes: number;
  selectedResourceId: string | null;
  selectedResourceRoomLabel: string | null;
  status: "RECOMMENDED_NEXT" | "WAITING_LATER" | "BLOCKED_DEPENDENCY" | "RESOURCE_UNAVAILABLE";
  instructionText: string;
}

export interface ReconcileTransition {
  kind:
    | "NO_SHOW_EXPIRED"
    | "RESOURCE_RECOVERED"
    | "TASK_BECAME_READY"
    | "TASK_BLOCKED_BY_DEPENDENCY";
  entityId: string;
  resourceId?: string;
  atMs: number;
  reason: string;
}

export interface ReconcileResult {
  nowMs: number;
  transitions: ReconcileTransition[];
  updatedTasks: EngineTask[];
  updatedResources: EngineResource[];
}

export interface RankingRuleContext {
  task: EngineTask;
  nowMs: number;
  policy: SchedulingPolicy;
  eligibility: EligibilityCheckResult;
}
