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
  const [statusReason, setStatusReason] = useState("Running late / maintenance");

  const [reassignModal, setReassignModal] = useState<ResourceView | null>(null);
  const [selectedStepId, setSelectedStepId] = useState("");
  const [selectedAltId, setSelectedAltId] = useState("");
  const [reassignReason, setReassignReason] = useState("Moved to another available room");

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch("/api/resources", { cache: "no-store" });
      if (!res.ok) throw new Error(await readApiError(res, "Could not load doctors and rooms."));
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
      setError(err instanceof Error ? err.message : "Could not load doctors and rooms.");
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
        reason: statusReason.trim() || "Updated by staff",
        expectedVersion: statusModalRes.version,
      }),
    });
    if (!res.ok) {
      setToast({ kind: "error", message: await readApiError(res, "Could not update status.") });
      return;
    }
    setStatusModalRes(null);
    setToast({ kind: "success", message: `${statusModalRes.name} status updated.` });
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
      setToast({ kind: "error", message: await readApiError(res, "Could not move patient.") });
      return;
    }
    setReassignModal(null);
    setToast({ kind: "success", message: `Moved ${task.patientPublicCode} to ${alt.name}.` });
    await load();
  };

  const handleToggleUrgencyPerm = async (target: StaffItem) => {
    const res = await fetch(`/api/staff/${target.id}/urgency-permission`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        canAssignUrgency: !target.canAssignUrgency,
        reason: `Updated urgency permission for ${target.displayName.split(" (")[0]}`,
      }),
    });
    if (!res.ok) {
      setToast({ kind: "error", message: await readApiError(res, "Could not update permission.") });
      return;
    }
    setToast({
      kind: "success",
      message: `Permission updated for ${target.displayName.split(" (")[0]}.`,
    });
    await load();
  };

  if (loading) return <LoadingState label="Loading doctors and test rooms..." />;
  if (error) return <ErrorBanner message={error} onRetry={() => void load()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight text-slate-900">
            Doctors &amp; Rooms
          </h1>
          <p className="mt-1 text-[14px] text-slate-500">
            Check who is free, report a delay or room closure, and move waiting patients safely.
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
          <Card
            key={res.id}
            className={res.status === "DOWN" || res.status === "DELAYED" ? "border-amber-300" : ""}
          >
            <CardContent className="space-y-3.5 p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[15px] font-semibold text-slate-900">{res.name}</p>
                  <p className="mt-0.5 text-[12.5px] text-slate-500">
                    {res.roomLabel} · {res.specialtyOrZone}
                  </p>
                </div>
                <ResourceStatusBadge status={res.status} />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {res.capabilities.map((c) => (
                  <Badge key={c.id} tone="neutral">
                    {c.name}
                  </Badge>
                ))}
              </div>

              <div className="rounded-xl bg-slate-50 p-3 text-[13px] text-slate-700 tabular-nums">
                <p>
                  Hours: {formatMinutesFromMidnight(res.shiftStartMinute)} –{" "}
                  {formatMinutesFromMidnight(res.shiftEndMinute)}
                </p>
                <p className="mt-1">
                  Waiting patients: <strong>{res.impactedTaskCount}</strong>
                </p>
                {res.unavailableUntil ? (
                  <p className="mt-1 text-amber-800">
                    Back around {formatIstTime(res.unavailableUntil)}
                  </p>
                ) : null}
                {res.activeTask ? (
                  <p className="mt-1 text-blue-700">
                    Currently seeing: {res.activeTask.patientPublicCode}
                  </p>
                ) : res.calledTask ? (
                  <p className="mt-1 text-amber-700">
                    Waiting for called patient: {res.calledTask.patientPublicCode}
                  </p>
                ) : null}
              </div>

              {isManager || (staff?.role === "DOCTOR" && staff.doctorResourceId === res.id) ? (
                <div className="flex flex-wrap gap-2 pt-0.5">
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
                    Update status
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
                      Move patient
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Staff Urgency Permission Table (Manager only) */}
      {isManager && staffList.length > 0 ? (
        <Card>
          <CardHeader className="flex-wrap">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-rose-600" />
              <CardTitle>Who can mark patients urgent</CardTitle>
            </div>
            <span className="text-[12.5px] text-slate-500">
              Doctors &amp; managers only · Cannot grant to yourself
            </span>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-3.5">Staff member</th>
                    <th className="px-5 py-3.5">Role</th>
                    <th className="px-5 py-3.5">Urgent access</th>
                    <th className="px-5 py-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[13.5px]">
                  {staffList.map((member) => {
                    const isSelf = member.id === staff?.id;
                    const ineligible = member.role === "RECEPTIONIST";
                    return (
                      <tr key={member.id}>
                        <td className="px-5 py-3.5 font-medium text-slate-900">
                          {member.displayName.split(" (")[0]} {isSelf ? "(you)" : ""}
                        </td>
                        <td className="px-5 py-3.5">
                          <Badge tone={member.role === "MANAGER" ? "indigo" : member.role === "DOCTOR" ? "teal" : "blue"}>
                            {member.role === "MANAGER" ? "Manager" : member.role === "DOCTOR" ? "Doctor" : "Reception"}
                          </Badge>
                        </td>
                        <td className="px-5 py-3.5">
                          <Badge tone={member.canAssignUrgency ? "rose" : "neutral"}>
                            {member.canAssignUrgency ? "Allowed" : "Not allowed"}
                          </Badge>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isSelf || ineligible}
                            title={
                              isSelf
                                ? "You cannot change your own access"
                                : ineligible
                                  ? "Reception staff cannot mark patients urgent"
                                  : "Every change is recorded"
                            }
                            onClick={() => void handleToggleUrgencyPerm(member)}
                          >
                            {member.canAssignUrgency ? "Remove access" : "Allow"}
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
        title={`Update status — ${statusModalRes?.name ?? ""}`}
        description="Patients currently being seen will not be interrupted."
        onClose={() => setStatusModalRes(null)}
      >
        <div className="space-y-4">
          <select
            aria-label="New status"
            value={targetStatus}
            onChange={(e) =>
              setTargetStatus(e.target.value as "AVAILABLE" | "DELAYED" | "DOWN")
            }
            className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
          >
            <option value="AVAILABLE">Back and free</option>
            <option value="DELAYED">Running late</option>
            {isManager ? <option value="DOWN">Temporarily offline</option> : null}
          </select>
          {targetStatus !== "AVAILABLE" ? (
            <div>
              <label htmlFor="dur-min" className="block text-[13px] font-medium text-slate-700">
                Expected delay or closure (minutes)
              </label>
              <input
                id="dur-min"
                type="number"
                min={5}
                max={480}
                value={durationMin}
                onChange={(e) => setDurationMin(Number(e.target.value))}
                className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>
          ) : null}
          <div>
            <label htmlFor="status-reason" className="block text-[13px] font-medium text-slate-700">
              Short note
            </label>
            <input
              id="status-reason"
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setStatusModalRes(null)}>Cancel</Button>
            <Button onClick={() => void handleUpdateStatus()}>Save update</Button>
          </div>
        </div>
      </Modal>

      {/* Move Patient Modal */}
      <Modal
        open={reassignModal !== null}
        title={`Move a waiting patient — ${reassignModal?.name ?? ""}`}
        description="Patients are only moved after your approval, and the change is logged."
        onClose={() => setReassignModal(null)}
      >
        {reassignModal ? (
          <div className="space-y-4">
            <div>
              <label htmlFor="move-patient" className="block text-[13px] font-medium text-slate-700">
                Patient to move
              </label>
              <select
                id="move-patient"
                value={selectedStepId}
                onChange={(e) => setSelectedStepId(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
              >
                {reassignModal.impactedTasks.map((t) => (
                  <option key={t.stepId} value={t.stepId}>
                    {t.patientPublicCode} — {t.testTypeCode}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="move-dest" className="block text-[13px] font-medium text-slate-700">
                Send to free room or doctor
              </label>
              <select
                id="move-dest"
                value={selectedAltId}
                onChange={(e) => setSelectedAltId(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
              >
                {reassignModal.compatibleAlternatives.map((alt) => (
                  <option key={alt.id} value={alt.id}>
                    {alt.name} ({alt.roomLabel})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="move-reason" className="block text-[13px] font-medium text-slate-700">
                Reason
              </label>
              <input
                id="move-reason"
                value={reassignReason}
                onChange={(e) => setReassignReason(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setReassignModal(null)}>Cancel</Button>
              <Button variant="teal" onClick={() => void handleApproveReassign()}>
                Confirm move
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
