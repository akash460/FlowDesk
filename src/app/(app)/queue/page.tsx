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
      if (!res.ok) throw new Error(await readApiError(res, "Could not load the queue."));
      const payload = (await res.json()) as QueuePayload;
      setData(payload);

      setSelectedResourceId((prev) => {
        if (prev && payload.resources.some((r) => r.id === prev)) return prev;
        const firstWithRec = payload.recommendations.find((d) => d.selected !== null);
        return firstWithRec?.resourceId ?? payload.resources[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the queue.");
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
      const recRes = await fetch(
        `/api/queue/recommend?resourceId=${encodeURIComponent(resource.id)}`,
        { cache: "no-store" },
      );
      if (!recRes.ok) throw new Error(await readApiError(recRes, "Could not check room availability."));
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
        const msg = await readApiError(res, "Another staff member updated this queue first.");
        notify("error", `${msg} List refreshed.`);
        await loadQueue();
        return;
      }
      if (!res.ok) throw new Error(await readApiError(res, "Could not call patient."));
      notify("success", `Patient called to ${resource.name}.`);
      setOverrideModal(null);
      setOverrideReason("");
      await loadQueue();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Could not call patient.");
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
        notify("error", await readApiError(res, "Status changed — refreshing list."));
        await loadQueue();
        return;
      }
      if (!res.ok) throw new Error(await readApiError(res, "Could not update visit."));
      const labels = {
        start: "Visit started.",
        complete: "Marked as done — room is free again.",
        "no-show": "Marked as missed call.",
        requeue: "Patient added back to the queue.",
      };
      notify("success", labels[action]);
      await loadQueue();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Could not update visit.");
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
      if (!res.ok) throw new Error(await readApiError(res, "Could not update urgency."));
      notify(
        "success",
        !urgentModalRow.urgent
          ? `${urgentModalRow.patientPublicCode} moved to Urgent priority.`
          : `Urgent priority removed for ${urgentModalRow.patientPublicCode}.`,
      );
      setUrgentModalRow(null);
      setUrgentReason("");
      await loadQueue();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Could not update urgency.");
    } finally {
      setBusyAction(false);
    }
  };

  const hasFilters = Boolean(
    filterTest || filterStatus || filterVisitType || prolongedOnly || urgentOnly,
  );
  const clearFilters = () => {
    setFilterTest("");
    setFilterStatus("");
    setFilterVisitType("");
    setProlongedOnly(false);
    setUrgentOnly(false);
  };

  if (loading) return <LoadingState label="Loading live patient queue..." />;
  if (error || !data) {
    return <ErrorBanner message={error ?? "Unable to load Live Queue."} onRetry={() => void loadQueue()} />;
  }

  return (
    <div className="space-y-6">
      <div aria-live="polite" className="sr-only">
        {liveAnnouncement}
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[24px] font-semibold tracking-tight text-slate-900">
              Live Queue
            </h1>
            {data.clock.mode === "DEMO" ? (
              <Badge tone="amber">
                <Clock className="h-3 w-3" />
                Demo clock · {formatIstTime(data.clock.operationalNow)}
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 text-[14px] text-slate-500">
            Showing {data.rows.length} of {data.totalMatching} patient steps · Pick a room or doctor below to see who is next.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadQueue()}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      {toast ? (
        <FeedbackToast
          kind={toast.kind}
          message={toast.message}
          onDismiss={() => setToast(null)}
        />
      ) : null}

      {/* Room Picker + Clear Next-Patient Card */}
      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Rooms &amp; doctors</CardTitle>
            <span className="text-[12.5px] text-slate-500">
              {data.resources.length} shown
            </span>
          </CardHeader>
          <CardContent className="max-h-[340px] space-y-2 overflow-y-auto p-3.5">
            {data.resources.map((res) => {
              const rec = data.recommendations.find((d) => d.resourceId === res.id);
              const selected = res.id === selectedResourceId;
              return (
                <button
                  key={res.id}
                  type="button"
                  onClick={() => setSelectedResourceId(res.id)}
                  className={`w-full rounded-xl border px-4 py-3 text-left transition-all cursor-pointer ${
                    selected
                      ? "border-blue-500 bg-blue-50/60"
                      : "border-slate-200/70 bg-white hover:border-slate-300 hover:bg-slate-50/50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-semibold text-slate-900">
                        {res.name}
                      </p>
                      <p className="text-[12.5px] text-slate-500">{res.roomLabel}</p>
                    </div>
                    <ResourceStatusBadge status={res.status} />
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2 text-[12.5px]">
                    <span className="truncate text-slate-600">
                      {rec?.selected
                        ? `Next: ${rec.selected.patientPublicCode} · ${rec.selected.testTypeName}`
                        : "Waiting for room or patient"}
                    </span>
                    {rec?.selected ? <TierBadge tier={rec.selected.tier} /> : null}
                  </div>
                </button>
              );
            })}
          </CardContent>
        </Card>

        {/* Plain-Language "Why This Patient Next?" Card */}
        <Card className="lg:col-span-7">
          <CardHeader className="flex-wrap">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <CardTitle>Why this patient is next</CardTitle>
                <p className="text-[12.5px] text-slate-500">
                  Clear reason behind the recommendation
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
                Call next patient
              </Button>
            ) : null}
          </CardHeader>
          <CardContent>
            {!activeDecision || !activeResource ? (
              <EmptyState
                title="Pick a room or doctor"
                description="Select anyone from the list on the left to see who should be called next and why."
              />
            ) : !activeDecision.selected ? (
              <div className="space-y-3">
                <p className="text-[15px] font-semibold text-slate-900">
                  {activeDecision.explanation.headline}
                </p>
                <p className="text-[13.5px] text-slate-600">
                  {activeDecision.explanation.summary}
                </p>
                {activeDecision.explanation.factorLines.length > 0 ? (
                  <ul className="space-y-1.5 rounded-xl bg-slate-50 p-4 text-[13px] text-slate-700">
                    {activeDecision.explanation.factorLines.map((line) => (
                      <li key={line}>• {line}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-100 bg-blue-50/40 p-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[15px] font-bold text-slate-900">
                        {activeDecision.selected.patientPublicCode}
                      </span>
                      <span className="text-[14px] font-medium text-slate-700">
                        · {activeDecision.selected.testTypeName}
                      </span>
                    </div>
                    <p className="mt-1 text-[13px] text-slate-600">
                      {activeDecision.explanation.summary}
                    </p>
                  </div>
                  <TierBadge tier={activeDecision.selected.tier} />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl bg-emerald-50/50 p-3.5">
                    <p className="text-xs font-semibold text-emerald-800">
                      Ready to start
                    </p>
                    <ul className="mt-2 space-y-1.5 text-[13px] text-emerald-950">
                      {activeDecision.explanation.eligibilityChecksPassed.map((c) => (
                        <li key={c} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          <span>{c}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3.5">
                    <p className="text-xs font-semibold text-slate-600">
                      Why ahead in line
                    </p>
                    <ul className="mt-2 space-y-1.5 text-[13px] text-slate-700 tabular-nums">
                      {activeDecision.explanation.factorLines.map((line) => (
                        <li key={line}>• {line}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {activeDecision.explanation.runnerUpComparison ? (
                  <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-[13px] text-slate-700">
                    <strong className="font-semibold text-slate-900">Compared to next in line:</strong>{" "}
                    {activeDecision.explanation.runnerUpComparison}
                  </p>
                ) : null}

                {isManager && activeDecision.rankedCandidates.length > 1 ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-[12.5px] text-slate-500">
                      Manager option:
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
        <CardContent className="flex flex-wrap items-center gap-3 px-5 py-3.5">
          <select
            aria-label="Filter by service"
            value={filterTest}
            onChange={(e) => setFilterTest(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-slate-700"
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
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-slate-700"
          >
            <option value="">All active</option>
            <option value="READY">Ready</option>
            <option value="CALLED">Called</option>
            <option value="IN_PROGRESS">In progress</option>
            <option value="BLOCKED">Waiting on tests</option>
            <option value="NO_SHOW">Missed call</option>
          </select>
          <select
            aria-label="Filter by visit type"
            value={filterVisitType}
            onChange={(e) => setFilterVisitType(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-[13px] text-slate-700"
          >
            <option value="">Appointments &amp; walk-ins</option>
            <option value="APPOINTMENT">Appointments only</option>
            <option value="WALK_IN">Walk-ins only</option>
          </select>
          <label className="inline-flex items-center gap-2 text-[13px] text-slate-700">
            <input
              type="checkbox"
              checked={prolongedOnly}
              onChange={(e) => setProlongedOnly(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            Waiting 45+ min
          </label>
          <label className="inline-flex items-center gap-2 text-[13px] text-slate-700">
            <input
              type="checkbox"
              checked={urgentOnly}
              onChange={(e) => setUrgentOnly(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            Urgent only
          </label>
          {hasFilters ? (
            <Button size="sm" variant="ghost" onClick={clearFilters}>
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
                title="No matching patients"
                description="Try clearing your filters or check Test Scenarios to add sample visits."
                action={
                  hasFilters ? (
                    <Button size="sm" variant="outline" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <table className="w-full min-w-[900px] border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3.5">Patient</th>
                  <th className="px-5 py-3.5">Service</th>
                  <th className="px-5 py-3.5">Type &amp; Priority</th>
                  <th className="px-5 py-3.5">Waited</th>
                  <th className="px-5 py-3.5">Estimated wait</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13.5px]">
                {data.rows.map((row) => (
                  <tr key={row.stepId} className="hover:bg-slate-50/60">
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <p className="font-mono font-semibold text-slate-900">
                        {row.patientPublicCode}
                      </p>
                      <p className="text-xs text-slate-500">{row.visitPublicRef}</p>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-slate-900">{row.testTypeName}</p>
                      {row.dependencyPendingCount > 0 ? (
                        <p className="text-xs text-amber-700">
                          Waiting for {row.dependencyPendingCount} earlier test(s)
                        </p>
                      ) : row.status === "CALLED" || row.status === "IN_PROGRESS" ? (
                        <p className="max-w-[240px] truncate text-xs text-teal-700">
                          {row.assignedResourceName ?? "Room assigned"}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={row.visitType === "APPOINTMENT" ? "indigo" : "neutral"}>
                          {row.visitType === "APPOINTMENT" ? "Appointment" : "Walk-in"}
                        </Badge>
                        {row.isLateAppointment ? <Badge tone="amber">Arrived late</Badge> : null}
                        {row.isEarlyAppointment ? <Badge tone="neutral">Early</Badge> : null}
                        <TierBadge tier={row.tier} />
                      </div>
                    </td>
                    <td className="tabular-nums whitespace-nowrap px-5 py-3.5">
                      <p className="font-semibold text-slate-900">
                        {Math.round(row.effectiveWaitMinutes)} min
                      </p>
                      {row.retainedCreditMinutes > 0 ? (
                        <p className="text-xs text-slate-500">
                          incl. {Math.round(row.retainedCreditMinutes)}m return credit
                        </p>
                      ) : null}
                    </td>
                    <td className="px-5 py-3.5">
                      <p
                        className={`text-[13px] font-medium ${
                          row.eta.unavailable ? "text-rose-700" : "text-slate-800"
                        }`}
                      >
                        {row.eta.displayText}
                      </p>
                      {row.eta.limitedHistory && !row.eta.unavailable ? (
                        <p className="text-xs text-slate-500">Early estimate</p>
                      ) : null}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex flex-col items-start gap-1">
                        <StepStatusBadge status={row.status} />
                        {row.assignedResourceName ? (
                          <span className="text-xs text-slate-500">
                            {row.assignedResourceName}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                        {row.status === "CALLED" ? (
                          <>
                            <Button
                              size="sm"
                              variant="teal"
                              disabled={busyAction}
                              onClick={() => void handleStepAction(row.stepId, "start", row.stepVersion)}
                            >
                              <Play className="h-3.5 w-3.5" />
                              Start
                            </Button>
                            {staff?.role !== "DOCTOR" ? (
                              <Button
                                size="sm"
                                variant="dangerOutline"
                                disabled={busyAction}
                                onClick={() => void handleStepAction(row.stepId, "no-show", row.stepVersion)}
                              >
                                <UserX className="h-3.5 w-3.5" />
                                Missed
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
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Done
                          </Button>
                        ) : null}
                        {row.status === "NO_SHOW" && staff?.role !== "DOCTOR" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyAction}
                            onClick={() => void handleStepAction(row.stepId, "requeue", row.stepVersion)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Add back
                          </Button>
                        ) : null}
                        {(row.status === "READY" || row.status === "BLOCKED") && (
                          <Button
                            size="sm"
                            variant={row.urgent ? "dangerOutline" : "outline"}
                            disabled={!canModifyUrgency || busyAction}
                            title={
                              canModifyUrgency
                                ? "Requires a brief reason"
                                : "Only authorised doctors or managers can mark urgent"
                            }
                            onClick={() => {
                              setUrgentModalRow(row);
                              setUrgentReason("");
                            }}
                          >
                            <AlertTriangle className="h-3.5 w-3.5" />
                            {row.urgent ? "Remove urgent" : "Urgent"}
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
        title={urgentModalRow?.urgent ? "Remove urgent priority" : "Mark patient as urgent"}
        description="Urgent priority should only be assigned by authorised staff with a short reason. Every change is logged."
        onClose={() => setUrgentModalRow(null)}
      >
        <div className="space-y-4">
          <div className="rounded-xl bg-slate-50 p-3.5 text-[13px] text-slate-700">
            Patient <strong>{urgentModalRow?.patientPublicCode}</strong> ·{" "}
            {urgentModalRow?.testTypeName}
          </div>
          <div>
            <label htmlFor="urgent-reason" className="block text-[13px] font-medium text-slate-700">
              Reason (required)
            </label>
            <textarea
              id="urgent-reason"
              value={urgentReason}
              onChange={(e) => setUrgentReason(e.target.value)}
              rows={3}
              placeholder="e.g., Doctor requested immediate attention after check-in"
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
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
              Save
            </Button>
          </div>
        </div>
      </Modal>

      {/* Override Modal */}
      <Modal
        open={overrideModal !== null}
        title="Call a different patient"
        description="Managers may choose another patient ahead of the suggestion with a short reason."
        onClose={() => setOverrideModal(null)}
      >
        <div className="space-y-4">
          <div className="rounded-xl bg-amber-50 p-3.5 text-[13px] text-amber-900">
            Calling <strong>{overrideModal?.candidate.patientPublicCode}</strong> to{" "}
            <strong>{overrideModal?.resource.name}</strong>
          </div>
          <div>
            <label htmlFor="override-reason" className="block text-[13px] font-medium text-slate-700">
              Reason (required)
            </label>
            <textarea
              id="override-reason"
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              rows={3}
              placeholder="e.g., Patient needs assistance staying with family member"
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900"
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
              Call patient
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
