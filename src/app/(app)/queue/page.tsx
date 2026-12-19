"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  UserX,
} from "lucide-react";
import { useStaff } from "@/components/auth/StaffContext";
import {
  Badge,
  ResourceStatusBadge,
  StepStatusBadge,
  TierBadge,
} from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import {
  EmptyState,
  ErrorBanner,
  FeedbackToast,
  LoadingState,
} from "@/components/ui/states";
import { formatIstTime, readApiError } from "@/lib/format";

interface QueueResource {
  id: string;
  code: string;
  name: string;
  category: "DOCTOR" | "STATION";
  roomLabel: string;
  status: string;
  version: number;
  activeTaskId: string | null;
  reservedByCalledTaskId: string | null;
}

interface RankedCandidateView {
  taskId: string;
  patientPublicCode: string;
  visitPublicRef: string;
  testTypeCode: string;
  testTypeName: string;
  visitType: "APPOINTMENT" | "WALK_IN";
  tier: 0 | 1 | 2;
  score: {
    baseEligibleWaitMinutes: number;
    retainedCreditMinutes: number;
    displacementCreditMinutes: number;
    effectiveWaitMinutes: number;
    appointmentBonusMinutes: number;
    totalScoreMinutes: number;
    agingFlag: boolean;
    isLateAppointment: boolean;
  };
  reasonCodes: string[];
}

interface DecisionView {
  resourceId: string;
  resourceCode: string;
  resourceName: string;
  policyVersion: string;
  policyHash: string;
  selected: RankedCandidateView | null;
  rankedCandidates: RankedCandidateView[];
  explanation: {
    headline: string;
    summary: string;
    eligibilityChecksPassed: string[];
    factorLines: string[];
    runnerUpComparison: string | null;
  };
}

interface QueueRow {
  stepId: string;
  visitId: string;
  visitPublicRef: string;
  patientPublicCode: string;
  visitType: "APPOINTMENT" | "WALK_IN";
  testTypeCode: string;
  testTypeName: string;
  status: string;
  urgent: boolean;
  urgentReason: string | null;
  eligibleWaitMinutes: number;
  effectiveWaitMinutes: number;
  appointmentAt: string | null;
  assignedResourceId: string | null;
  assignedResourceCode: string | null;
  assignedResourceName: string | null;
  tier: 0 | 1 | 2 | null;
  agingFlag: boolean;
  isLateAppointment: boolean;
  isEarlyAppointment: boolean;
  scoreTotalMinutes: number | null;
  appointmentBonusMinutes: number;
  retainedCreditMinutes: number;
  displacementCreditMinutes: number;
  eta: {
    unavailable: boolean;
    displayText: string;
    limitedHistory: boolean;
  };
  nextStepInstruction: string | null;
  dependencyPendingCount: number;
  stepVersion: number;
  requeueCount: number;
}

interface QueuePayload {
  clock: {
    mode: "REAL" | "DEMO";
    dayKey: string;
    operationalNow: string;
    snapshotName: string | null;
  };
  policyVersion: string;
  resources: QueueResource[];
  recommendations: DecisionView[];
  rows: QueueRow[];
  totalMatching: number;
}

export default function LiveQueuePage() {
  const { staff } = useStaff();
  const [data, setData] = useState<QueuePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const [busyAction, setBusyAction] = useState(false);

  const [selectedResourceId, setSelectedResourceId] = useState<string | null>(null);
  const [filterTest, setFilterTest] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterVisitType, setFilterVisitType] = useState("");
  const [prolongedOnly, setProlongedOnly] = useState(false);
  const [urgentOnly, setUrgentOnly] = useState(false);

  const [urgentModalRow, setUrgentModalRow] = useState<QueueRow | null>(null);
  const [urgentReason, setUrgentReason] = useState("");
  const [overrideModal, setOverrideModal] = useState<{
    candidate: RankedCandidateView;
    resource: QueueResource;
  } | null>(null);
  const [overrideReason, setOverrideReason] = useState("");

  const canModifyUrgency = Boolean(
    staff && (staff.role === "DOCTOR" || staff.role === "MANAGER") && staff.canAssignUrgency,
  );
  const isManager = staff?.role === "MANAGER";

  const loadQueue = useCallback(async () => {
    try {
      setError(null);
      const params = new URLSearchParams();
      if (filterTest) params.set("testTypeCode", filterTest);
      if (filterStatus) params.set("status", filterStatus);
      if (filterVisitType) params.set("visitType", filterVisitType);
      if (prolongedOnly) params.set("prolongedOnly", "true");
      if (urgentOnly) params.set("urgentOnly", "true");
      params.set("limit", "100");

      const res = await fetch(`/api/queue?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) throw new Error(await readApiError(res, "Failed to load queue."));
      const payload = (await res.json()) as QueuePayload;
      setData(payload);

      setSelectedResourceId((prev) => {
        if (prev && payload.resources.some((r) => r.id === prev)) return prev;
        const firstWithRec = payload.recommendations.find((d) => d.selected !== null);
        return firstWithRec?.resourceId ?? payload.resources[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load queue.");
    } finally {
      setLoading(false);
    }
  }, [filterTest, filterStatus, filterVisitType, prolongedOnly, urgentOnly]);

  useEffect(() => {
    void loadQueue();
    const timer = window.setInterval(() => void loadQueue(), 12000);
    return () => window.clearInterval(timer);
  }, [loadQueue]);

  const activeResource = useMemo(
    () => data?.resources.find((r) => r.id === selectedResourceId) ?? null,
    [data, selectedResourceId],
  );

  const activeDecision = useMemo(
    () => data?.recommendations.find((d) => d.resourceId === selectedResourceId) ?? null,
    [data, selectedResourceId],
  );

  const notify = (kind: "success" | "error", message: string) => {
    setToast({ kind, message });
    setLiveAnnouncement(message);
  };

  const handleApproveCall = async (
    resource: QueueResource,
    visitStepId: string,
    overrideReasonText?: string,
  ) => {
    const row = data?.rows.find((r) => r.stepId === visitStepId);
    setBusyAction(true);
    try {
      // Fetch exact current versions before approval so optimistic concurrency reflects live state.
      const recRes = await fetch(
        `/api/queue/recommend?resourceId=${encodeURIComponent(resource.id)}`,
        { cache: "no-store" },
      );
      if (!recRes.ok) throw new Error(await readApiError(recRes, "Could not fetch resource state."));
      const recData = (await recRes.json()) as {
        expectedResourceVersion: number;
        expectedStepVersion: number | null;
      };
      const expectedStepVersion =
        row?.stepVersion ?? recData.expectedStepVersion ?? 1;

      const res = await fetch("/api/queue/approve-call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resourceId: resource.id,
          visitStepId,
          expectedStepVersion,
          expectedResourceVersion: recData.expectedResourceVersion,
          ...(overrideReasonText ? { overrideReason: overrideReasonText } : {}),
        }),
      });
      if (res.status === 409) {
        const msg = await readApiError(res, "Queue changed before approval. Refreshed.");
        notify("error", `${msg} Refreshing queue.`);
        await loadQueue();
        return;
      }
      if (!res.ok) throw new Error(await readApiError(res, "Approval failed."));
      notify("success", `Called patient to ${resource.name} and persisted DecisionSnapshot.`);
      setOverrideModal(null);
      setOverrideReason("");
      await loadQueue();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Failed to call patient.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleStepAction = async (
    stepId: string,
    action: "start" | "complete" | "no-show" | "requeue",
    expectedVersion: number,
  ) => {
    setBusyAction(true);
    try {
      const res = await fetch(`/api/queue/steps/${stepId}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedVersion }),
      });
      if (res.status === 409) {
        notify("error", await readApiError(res, "Action rejected due to state conflict."));
        await loadQueue();
        return;
      }
      if (!res.ok) throw new Error(await readApiError(res, `Failed to ${action} step.`));
      notify("success", `Step ${action.replace("-", " ")} completed.`);
      await loadQueue();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleUrgencySubmit = async () => {
    if (!urgentModalRow || urgentReason.trim().length < 5) return;
    setBusyAction(true);
    try {
      const res = await fetch(`/api/queue/steps/${urgentModalRow.stepId}/urgency`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          urgent: !urgentModalRow.urgent,
          reason: urgentReason.trim(),
          expectedVersion: urgentModalRow.stepVersion,
        }),
      });
      if (!res.ok) throw new Error(await readApiError(res, "Failed to update urgency."));
      notify(
        "success",
        !urgentModalRow.urgent
          ? `Marked ${urgentModalRow.patientPublicCode} urgent (Tier 0) and audited.`
          : `Removed urgent flag for ${urgentModalRow.patientPublicCode}.`,
      );
      setUrgentModalRow(null);
      setUrgentReason("");
      await loadQueue();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Urgency update failed.");
    } finally {
      setBusyAction(false);
    }
  };

  if (loading) return <LoadingState label="Computing eligible queues and recommendations..." />;
  if (error || !data) {
    return <ErrorBanner message={error ?? "Unable to load Live Queue."} onRetry={() => void loadQueue()} />;
  }

  return (
    <div className="space-y-5">
      <div aria-live="polite" className="sr-only">
        {liveAnnouncement}
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Live Queue
            </h1>
            {data.clock.mode === "DEMO" ? (
              <Badge tone="amber">
                <Clock className="h-3 w-3" />
                SIMULATED · {formatIstTime(data.clock.operationalNow)} IST
              </Badge>
            ) : null}
            <Badge tone="neutral">Policy {data.policyVersion}</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Showing {data.rows.length} of {data.totalMatching} active queue steps. Eligibility precedes ranking.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadQueue()}>
          <RefreshCw className="h-3.5 w-3.5" />
          Reconcile &amp; Refresh
        </Button>
      </div>

      {toast ? (
        <FeedbackToast
          kind={toast.kind}
          message={toast.message}
          onDismiss={() => setToast(null)}
        />
      ) : null}

      {/* Resource Selector Strip + Prominent "Why This Patient Next?" Panel */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Select Compatible Resource</CardTitle>
            <span className="text-xs text-slate-400">{data.resources.length} visible</span>
          </CardHeader>
          <CardContent className="max-h-[340px] space-y-2 overflow-y-auto p-3">
            {data.resources.map((res) => {
              const rec = data.recommendations.find((d) => d.resourceId === res.id);
              const selected = res.id === selectedResourceId;
              return (
                <button
                  key={res.id}
                  type="button"
                  onClick={() => setSelectedResourceId(res.id)}
                  className={`w-full rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                    selected
                      ? "border-blue-500 bg-blue-50/70 ring-1 ring-blue-500/30"
                      : "border-slate-200/80 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {res.name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {res.code} · {res.roomLabel}
                      </p>
                    </div>
                    <ResourceStatusBadge status={res.status} />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px]">
                    <span className="text-slate-600">
                      {rec?.selected
                        ? `Next: ${rec.selected.patientPublicCode} (${rec.selected.testTypeCode})`
                        : "No eligible candidate"}
                    </span>
                    {rec?.selected ? <TierBadge tier={rec.selected.tier} /> : null}
                  </div>
                </button>
              );
            })}
          </CardContent>
        </Card>

        {/* SIGNATURE FEATURE: Why This Patient Next? */}
        <Card className="border-blue-200/80 bg-gradient-to-br from-white to-blue-50/40 lg:col-span-7">
          <CardHeader className="flex-wrap">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600 text-white">
                <Sparkles className="h-3.5 w-3.5" />
              </div>
              <div>
                <CardTitle>Why This Patient Next?</CardTitle>
                <p className="text-[11px] text-slate-500">
                  Derived directly from the engine decision · Policy hash{" "}
                  <span className="font-mono">{activeDecision?.policyHash ?? "—"}</span>
                </p>
              </div>
            </div>
            {activeDecision?.selected && activeResource ? (
              <Button
                size="md"
                disabled={busyAction || activeResource.status !== "AVAILABLE"}
                onClick={() =>
                  void handleApproveCall(activeResource, activeDecision.selected!.taskId)
                }
              >
                <CheckCircle2 className="h-4 w-4" />
                Approve &amp; Call Next
              </Button>
            ) : null}
          </CardHeader>
          <CardContent>
            {!activeDecision || !activeResource ? (
              <EmptyState
                title="Choose a resource"
                description="Select any doctor or diagnostic station on the left to inspect eligibility and ranked candidates."
              />
            ) : !activeDecision.selected ? (
              <div className="space-y-3">
                <p className="text-sm font-semibold text-slate-800">
                  {activeDecision.explanation.headline}
                </p>
                <p className="text-xs text-slate-600">
                  {activeDecision.explanation.summary}
                </p>
                {activeDecision.explanation.factorLines.length > 0 ? (
                  <ul className="space-y-1.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs text-slate-700">
                    {activeDecision.explanation.factorLines.map((line) => (
                      <li key={line}>• {line}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200/70 bg-white p-3.5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900">
                        {activeDecision.selected.patientPublicCode}
                      </span>
                      <Badge tone="neutral">{activeDecision.selected.testTypeName}</Badge>
                      <Badge tone={activeDecision.selected.visitType === "APPOINTMENT" ? "indigo" : "neutral"}>
                        {activeDecision.selected.visitType}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      {activeDecision.explanation.summary}
                    </p>
                  </div>
                  <TierBadge tier={activeDecision.selected.tier} />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/40 p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
                      Stage A · Eligibility Passed
                    </p>
                    <ul className="mt-2 space-y-1 text-xs text-emerald-900">
                      {activeDecision.explanation.eligibilityChecksPassed.map((c) => (
                        <li key={c} className="flex items-start gap-1.5">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          <span>{c}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Stage B · Score Breakdown
                    </p>
                    <ul className="mt-2 space-y-1 text-xs text-slate-700 tabular-nums">
                      {activeDecision.explanation.factorLines.map((line) => (
                        <li key={line}>• {line}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {activeDecision.explanation.runnerUpComparison ? (
                  <p className="rounded-lg bg-slate-100 px-3 py-2 text-xs text-slate-700">
                    <strong>vs Runner-up:</strong> {activeDecision.explanation.runnerUpComparison}
                  </p>
                ) : null}

                {isManager && activeDecision.rankedCandidates.length > 1 ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-[11px] font-medium text-slate-500">
                      Manager override candidate:
                    </span>
                    {activeDecision.rankedCandidates.slice(1, 3).map((cand) => (
                      <Button
                        key={cand.taskId}
                        variant="outline"
                        size="sm"
                        disabled={busyAction || activeResource.status !== "AVAILABLE"}
                        onClick={() =>
                          setOverrideModal({ candidate: cand, resource: activeResource })
                        }
                      >
                        Call {cand.patientPublicCode} instead
                      </Button>
                    ))}
                  </div>
                ) : null}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 py-3.5">
          <select
            aria-label="Filter by test type"
            value={filterTest}
            onChange={(e) => setFilterTest(e.target.value)}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
          >
            <option value="">All services</option>
            {["CBC", "GLU", "LIPID", "URINE", "THYROID", "LFT", "ECG", "USG", "XRAY", "CONSULT"].map(
              (code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ),
            )}
          </select>
          <select
            aria-label="Filter by status"
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
          >
            <option value="">Active statuses</option>
            <option value="READY">Ready</option>
            <option value="CALLED">Called</option>
            <option value="IN_PROGRESS">In progress</option>
            <option value="BLOCKED">Blocked</option>
            <option value="NO_SHOW">No-show</option>
          </select>
          <select
            aria-label="Filter by visit type"
            value={filterVisitType}
            onChange={(e) => setFilterVisitType(e.target.value)}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700"
          >
            <option value="">All visit types</option>
            <option value="APPOINTMENT">Appointments</option>
            <option value="WALK_IN">Walk-ins</option>
          </select>
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={prolongedOnly}
              onChange={(e) => setProlongedOnly(e.target.checked)}
              className="rounded border-slate-300"
            />
            Prolonged wait (≥45m)
          </label>
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={urgentOnly}
              onChange={(e) => setUrgentOnly(e.target.checked)}
              className="rounded border-slate-300"
            />
            Urgent only
          </label>
          {filterTest || filterStatus || filterVisitType || prolongedOnly || urgentOnly ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setFilterTest("");
                setFilterStatus("");
                setFilterVisitType("");
                setProlongedOnly(false);
                setUrgentOnly(false);
              }}
            >
              Clear filters
            </Button>
          ) : null}
        </CardContent>
      </Card>

      {/* Queue Table */}
      <Card>
        <div className="overflow-x-auto">
          {data.rows.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No tasks match current filters"
                description="Clear filters or check Chaos Panel / Patients to add visits."
                action={
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setFilterTest("");
                      setFilterStatus("");
                      setFilterVisitType("");
                      setProlongedOnly(false);
                      setUrgentOnly(false);
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            </div>
          ) : (
            <table className="w-full min-w-[920px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Patient / Visit</th>
                  <th className="px-4 py-3">Service &amp; Next Step</th>
                  <th className="px-4 py-3">Type / Tier</th>
                  <th className="px-4 py-3">Wait / Score</th>
                  <th className="px-4 py-3">ETA Range</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.rows.map((row) => (
                  <tr key={row.stepId} className="hover:bg-slate-50/60">
                    <td className="whitespace-nowrap px-4 py-3">
                      <p className="font-mono text-xs font-semibold text-slate-900">
                        {row.patientPublicCode}
                      </p>
                      <p className="text-[11px] text-slate-500">{row.visitPublicRef}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-800">{row.testTypeName}</p>
                      {row.dependencyPendingCount > 0 ? (
                        <p className="text-[11px] text-amber-700">
                          Waiting on {row.dependencyPendingCount} prerequisite(s)
                        </p>
                      ) : row.status === "CALLED" || row.status === "IN_PROGRESS" ? (
                        <p className="max-w-[240px] truncate text-[11px] text-teal-700">
                          {row.nextStepInstruction ?? `Assigned to ${row.assignedResourceName ?? "resource"}`}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col items-start gap-1">
                        <div className="flex items-center gap-1">
                          <Badge tone={row.visitType === "APPOINTMENT" ? "indigo" : "neutral"}>
                            {row.visitType === "APPOINTMENT" ? "Appt" : "Walk-in"}
                          </Badge>
                          {row.isLateAppointment ? <Badge tone="amber">Late → WI</Badge> : null}
                          {row.isEarlyAppointment ? <Badge tone="neutral">Early</Badge> : null}
                        </div>
                        <TierBadge tier={row.tier} />
                      </div>
                    </td>
                    <td className="tabular-nums px-4 py-3">
                      <p className="font-semibold text-slate-900">
                        {row.effectiveWaitMinutes.toFixed(0)} min
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {row.scoreTotalMinutes != null
                          ? `Score ${row.scoreTotalMinutes.toFixed(0)}`
                          : "—"}
                        {row.appointmentBonusMinutes > 0 ? ` (+${row.appointmentBonusMinutes})` : ""}
                        {row.retainedCreditMinutes > 0 ? ` (RQ +${row.retainedCreditMinutes})` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p
                        className={`text-xs font-medium ${
                          row.eta.unavailable ? "text-rose-700" : "text-slate-700"
                        }`}
                      >
                        {row.eta.displayText}
                      </p>
                      {row.eta.limitedHistory && !row.eta.unavailable ? (
                        <p className="text-[10px] text-amber-700">Limited history buffer</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col items-start gap-1">
                        <StepStatusBadge status={row.status} />
                        {row.assignedResourceCode ? (
                          <span className="text-[11px] text-slate-500">
                            {row.assignedResourceCode}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        {row.status === "CALLED" ? (
                          <>
                            <Button
                              size="sm"
                              variant="teal"
                              disabled={busyAction}
                              onClick={() => void handleStepAction(row.stepId, "start", row.stepVersion)}
                            >
                              <Play className="h-3 w-3" />
                              Start
                            </Button>
                            {staff?.role !== "DOCTOR" ? (
                              <Button
                                size="sm"
                                variant="dangerOutline"
                                disabled={busyAction}
                                onClick={() => void handleStepAction(row.stepId, "no-show", row.stepVersion)}
                              >
                                <UserX className="h-3 w-3" />
                                No-show
                              </Button>
                            ) : null}
                          </>
                        ) : null}
                        {row.status === "IN_PROGRESS" ? (
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={busyAction}
                            onClick={() => void handleStepAction(row.stepId, "complete", row.stepVersion)}
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            Complete
                          </Button>
                        ) : null}
                        {row.status === "NO_SHOW" && staff?.role !== "DOCTOR" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyAction}
                            onClick={() => void handleStepAction(row.stepId, "requeue", row.stepVersion)}
                          >
                            <RotateCcw className="h-3 w-3" />
                            Requeue
                          </Button>
                        ) : null}
                        {(row.status === "READY" || row.status === "BLOCKED") && (
                          <Button
                            size="sm"
                            variant={row.urgent ? "dangerOutline" : "outline"}
                            disabled={!canModifyUrgency || busyAction}
                            title={
                              canModifyUrgency
                                ? "Requires mandatory clinical urgency reason"
                                : "Requires DOCTOR or MANAGER with canAssignUrgency=true"
                            }
                            onClick={() => {
                              setUrgentModalRow(row);
                              setUrgentReason("");
                            }}
                          >
                            <AlertTriangle className="h-3 w-3" />
                            {row.urgent ? "Clear urgent" : "Mark urgent"}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {/* Urgency Modal */}
      <Modal
        open={urgentModalRow !== null}
        title={urgentModalRow?.urgent ? "Remove Urgency Designation" : "Assign Clinical Urgency (Tier 0)"}
        description="Urgency is strictly a human decision by authorised staff with canAssignUrgency=true. Reason and actor are permanently audited."
        onClose={() => setUrgentModalRow(null)}
      >
        <div className="space-y-4">
          <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
            Patient <strong>{urgentModalRow?.patientPublicCode}</strong> ·{" "}
            {urgentModalRow?.testTypeName}
          </div>
          <div>
            <label htmlFor="urgent-reason" className="block text-xs font-medium text-slate-700">
              Mandatory reason (min 5 characters)
            </label>
            <textarea
              id="urgent-reason"
              value={urgentReason}
              onChange={(e) => setUrgentReason(e.target.value)}
              rows={3}
              placeholder="e.g., Clinical lead escalation after in-person review"
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setUrgentModalRow(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={urgentReason.trim().length < 5 || busyAction}
              onClick={() => void handleUrgencySubmit()}
            >
              Confirm &amp; Audit
            </Button>
          </div>
        </div>
      </Modal>

      {/* Manager Override Modal */}
      <Modal
        open={overrideModal !== null}
        title="Manager Override — Call Different Candidate"
        description="Overriding the engine recommendation requires a logged operational reason stored inside DecisionSnapshot."
        onClose={() => setOverrideModal(null)}
      >
        <div className="space-y-4">
          <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
            Override selection: <strong>{overrideModal?.candidate.patientPublicCode}</strong> at{" "}
            <strong>{overrideModal?.resource.name}</strong>
          </div>
          <div>
            <label htmlFor="override-reason" className="block text-xs font-medium text-slate-700">
              Mandatory override reason
            </label>
            <textarea
              id="override-reason"
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              rows={3}
              placeholder="e.g., Patient requested to stay together with mobility escort"
              className="mt-1.5 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOverrideModal(null)}>
              Cancel
            </Button>
            <Button
              disabled={overrideReason.trim().length < 3 || busyAction}
              onClick={() => {
                if (overrideModal) {
                  void handleApproveCall(
                    overrideModal.resource,
                    overrideModal.candidate.taskId,
                    overrideReason.trim(),
                  );
                }
              }}
            >
              Approve Override
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
