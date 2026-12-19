"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, RefreshCw, ShieldAlert, Wrench } from "lucide-react";
import { useStaff } from "@/components/auth/StaffContext";
import { Badge, ResourceStatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import {
  ErrorBanner,
  FeedbackToast,
  LoadingState,
} from "@/components/ui/states";
import {
  formatIstTime,
  formatMinutesFromMidnight,
  readApiError,
} from "@/lib/format";

interface ResourceView {
  id: string;
  code: string;
  name: string;
  category: "DOCTOR" | "STATION";
  specialtyOrZone: string;
  roomLabel: string;
  shiftStartMinute: number;
  shiftEndMinute: number;
  status: string;
  unavailableUntil: string | null;
  unavailableReason: string | null;
  version: number;
  capabilities: Array<{ id: string; code: string; name: string }>;
  activeTask: { patientPublicCode: string; testTypeCode: string } | null;
  calledTask: { patientPublicCode: string; testTypeCode: string } | null;
  impactedTaskCount: number;
  impactedTasks: Array<{
    stepId: string;
    patientPublicCode: string;
    testTypeCode: string;
    status: string;
    stepVersion: number;
  }>;
  compatibleAlternatives: Array<{
    id: string;
    code: string;
    name: string;
    roomLabel: string;
    version: number;
    sharedTestTypeCodes: string[];
  }>;
}

interface StaffItem {
  id: string;
  displayName: string;
  role: "RECEPTIONIST" | "DOCTOR" | "MANAGER";
  active: boolean;
  canAssignUrgency: boolean;
  demoReviewer: boolean;
}

export default function ResourcesPage() {
  const { staff } = useStaff();
  const isManager = staff?.role === "MANAGER";

  const [resources, setResources] = useState<ResourceView[]>([]);
  const [staffList, setStaffList] = useState<StaffItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "success" | "error"; message: string } | null>(null);

  const [statusModalRes, setStatusModalRes] = useState<ResourceView | null>(null);
  const [targetStatus, setTargetStatus] = useState<"AVAILABLE" | "DELAYED" | "DOWN">("DELAYED");
  const [durationMin, setDurationMin] = useState(45);
  const [statusReason, setStatusReason] = useState("Doctor delay / maintenance window");

  const [reassignModal, setReassignModal] = useState<ResourceView | null>(null);
  const [selectedStepId, setSelectedStepId] = useState("");
  const [selectedAltId, setSelectedAltId] = useState("");
  const [reassignReason, setReassignReason] = useState("Approved reroute during disruption");

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch("/api/resources", { cache: "no-store" });
      if (!res.ok) throw new Error(await readApiError(res, "Failed to load resources."));
      const data = (await res.json()) as { items: ResourceView[] };
      setResources(data.items);

      if (isManager) {
        const sRes = await fetch("/api/staff", { cache: "no-store" });
        if (sRes.ok) {
          const sData = (await sRes.json()) as { items: StaffItem[] };
          setStaffList(sData.items);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load resources.");
    } finally {
      setLoading(false);
    }
  }, [isManager]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleUpdateStatus = async () => {
    if (!statusModalRes) return;
    const res = await fetch(`/api/resources/${statusModalRes.id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: targetStatus,
        durationMinutes: targetStatus === "AVAILABLE" ? null : durationMin,
        reason: statusReason.trim() || `Marked ${targetStatus}`,
        expectedVersion: statusModalRes.version,
      }),
    });
    if (!res.ok) {
      setToast({ kind: "error", message: await readApiError(res, "Update failed.") });
      return;
    }
    setStatusModalRes(null);
    setToast({ kind: "success", message: `${statusModalRes.name} updated to ${targetStatus}.` });
    await load();
  };

  const handleApproveReassign = async () => {
    if (!reassignModal || !selectedStepId || !selectedAltId) return;
    const task = reassignModal.impactedTasks.find((t) => t.stepId === selectedStepId);
    const alt = reassignModal.compatibleAlternatives.find((a) => a.id === selectedAltId);
    if (!task || !alt) return;

    const res = await fetch(`/api/queue/steps/${task.stepId}/reassign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetResourceId: alt.id,
        expectedStepVersion: task.stepVersion,
        expectedTargetResourceVersion: alt.version,
        reason: reassignReason.trim(),
      }),
    });
    if (!res.ok) {
      setToast({ kind: "error", message: await readApiError(res, "Reassignment rejected.") });
      return;
    }
    setReassignModal(null);
    setToast({ kind: "success", message: `Approved reassignment of ${task.patientPublicCode} to ${alt.name}.` });
    await load();
  };

  const handleToggleUrgencyPerm = async (target: StaffItem) => {
    const res = await fetch(`/api/staff/${target.id}/urgency-permission`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        canAssignUrgency: !target.canAssignUrgency,
        reason: `Manager audited permission change for ${target.displayName}`,
      }),
    });
    if (!res.ok) {
      setToast({ kind: "error", message: await readApiError(res, "Permission change denied.") });
      return;
    }
    setToast({
      kind: "success",
      message: `Updated canAssignUrgency for ${target.displayName} (audited in EventLog).`,
    });
    await load();
  };

  if (loading) return <LoadingState label="Loading doctors and diagnostic stations..." />;
  if (error) return <ErrorBanner message={error} onRetry={() => void load()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Doctors &amp; Stations
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage shifts, record delays or outages, and approve compatible rerouting.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      {toast ? (
        <FeedbackToast kind={toast.kind} message={toast.message} onDismiss={() => setToast(null)} />
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {resources.map((res) => (
          <Card key={res.id} className={res.status === "DOWN" || res.status === "DELAYED" ? "border-rose-200" : ""}>
            <CardContent className="space-y-3 p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{res.name}</p>
                  <p className="text-xs text-slate-500">
                    {res.code} · {res.roomLabel} · {res.specialtyOrZone}
                  </p>
                </div>
                <ResourceStatusBadge status={res.status} />
              </div>

              <div className="flex flex-wrap gap-1">
                {res.capabilities.map((c) => (
                  <Badge key={c.id} tone="neutral">
                    {c.code}
                  </Badge>
                ))}
              </div>

              <div className="rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600 tabular-nums">
                <p>
                  Shift: {formatMinutesFromMidnight(res.shiftStartMinute)}–
                  {formatMinutesFromMidnight(res.shiftEndMinute)} IST
                </p>
                <p className="mt-0.5">
                  Impacted waiting tasks: <strong>{res.impactedTaskCount}</strong>
                </p>
                {res.unavailableUntil ? (
                  <p className="mt-0.5 text-rose-700">
                    Unavailable until {formatIstTime(res.unavailableUntil)} IST ({res.unavailableReason})
                  </p>
                ) : null}
                {res.activeTask ? (
                  <p className="mt-0.5 text-blue-700">
                    Active: {res.activeTask.patientPublicCode} ({res.activeTask.testTypeCode})
                  </p>
                ) : res.calledTask ? (
                  <p className="mt-0.5 text-amber-700">
                    Reserved (called): {res.calledTask.patientPublicCode}
                  </p>
                ) : null}
              </div>

              {isManager || (staff?.role === "DOCTOR" && staff.doctorResourceId === res.id) ? (
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setStatusModalRes(res);
                      setTargetStatus(res.category === "DOCTOR" ? "DELAYED" : "DOWN");
                      setDurationMin(res.category === "DOCTOR" ? 45 : 60);
                    }}
                  >
                    <Wrench className="h-3.5 w-3.5" />
                    Update Status
                  </Button>
                  {isManager &&
                  res.impactedTasks.length > 0 &&
                  res.compatibleAlternatives.length > 0 ? (
                    <Button
                      size="sm"
                      variant="teal"
                      onClick={() => {
                        setReassignModal(res);
                        setSelectedStepId(res.impactedTasks[0]?.stepId ?? "");
                        setSelectedAltId(res.compatibleAlternatives[0]?.id ?? "");
                      }}
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" />
                      Propose Reroute
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Staff Urgency Permission Administration (Manager only) */}
      {isManager && staffList.length > 0 ? (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-rose-600" />
              <CardTitle>Staff Clinical Urgency Permission (Audited)</CardTitle>
            </div>
            <span className="text-xs text-slate-500">
              Honored only for DOCTOR / MANAGER · Self-grant blocked
            </span>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3">Staff Member</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Urgency Flag</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {staffList.map((member) => {
                    const isSelf = member.id === staff?.id;
                    const ineligible = member.role === "RECEPTIONIST";
                    return (
                      <tr key={member.id}>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {member.displayName} {isSelf ? "(you)" : ""}
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={member.role === "MANAGER" ? "indigo" : member.role === "DOCTOR" ? "teal" : "blue"}>
                            {member.role}
                          </Badge>
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={member.canAssignUrgency ? "rose" : "neutral"}>
                            {member.canAssignUrgency ? "Permitted" : "Not permitted"}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isSelf || ineligible}
                            title={
                              isSelf
                                ? "Cannot modify your own urgency permission"
                                : ineligible
                                  ? "Receptionists cannot receive urgency permission"
                                  : "Audited manager action"
                            }
                            onClick={() => void handleToggleUrgencyPerm(member)}
                          >
                            {member.canAssignUrgency ? "Revoke" : "Grant"}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Status Update Modal */}
      <Modal
        open={statusModalRes !== null}
        title={`Update Availability — ${statusModalRes?.name ?? ""}`}
        description="Active in-progress services cannot be silently interrupted."
        onClose={() => setStatusModalRes(null)}
      >
        <div className="space-y-4">
          <select
            value={targetStatus}
            onChange={(e) =>
              setTargetStatus(e.target.value as "AVAILABLE" | "DELAYED" | "DOWN")
            }
            className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
          >
            <option value="AVAILABLE">AVAILABLE (restore)</option>
            <option value="DELAYED">DELAYED (doctor delay)</option>
            {isManager ? <option value="DOWN">DOWN (equipment outage)</option> : null}
          </select>
          {targetStatus !== "AVAILABLE" ? (
            <div>
              <label htmlFor="dur-min" className="block text-xs font-medium text-slate-700">
                Expected duration (minutes)
              </label>
              <input
                id="dur-min"
                type="number"
                min={5}
                max={480}
                value={durationMin}
                onChange={(e) => setDurationMin(Number(e.target.value))}
                className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
          ) : null}
          <div>
            <label htmlFor="status-reason" className="block text-xs font-medium text-slate-700">
              Audit reason
            </label>
            <input
              id="status-reason"
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
              className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setStatusModalRes(null)}>Cancel</Button>
            <Button onClick={() => void handleUpdateStatus()}>Apply &amp; Audit</Button>
          </div>
        </div>
      </Modal>

      {/* Reroute Modal */}
      <Modal
        open={reassignModal !== null}
        title={`Approve Compatible Reroute — ${reassignModal?.name ?? ""}`}
        description="Reassignment always requires human approval and logs previous and new resource."
        onClose={() => setReassignModal(null)}
      >
        {reassignModal ? (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">Impacted waiting task</label>
              <select
                value={selectedStepId}
                onChange={(e) => setSelectedStepId(e.target.value)}
                className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                {reassignModal.impactedTasks.map((t) => (
                  <option key={t.stepId} value={t.stepId}>
                    {t.patientPublicCode} — {t.testTypeCode} ({t.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Compatible available resource</label>
              <select
                value={selectedAltId}
                onChange={(e) => setSelectedAltId(e.target.value)}
                className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                {reassignModal.compatibleAlternatives.map((alt) => (
                  <option key={alt.id} value={alt.id}>
                    {alt.name} ({alt.code}) — {alt.sharedTestTypeCodes.join(", ")}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Mandatory reason</label>
              <input
                value={reassignReason}
                onChange={(e) => setReassignReason(e.target.value)}
                className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setReassignModal(null)}>Cancel</Button>
              <Button variant="teal" onClick={() => void handleApproveReassign()}>
                Approve Reassignment
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
