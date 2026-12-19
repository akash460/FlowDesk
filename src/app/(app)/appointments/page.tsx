"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarClock, CheckCircle2, RefreshCw, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  EmptyState,
  ErrorBanner,
  FeedbackToast,
  LoadingState,
} from "@/components/ui/states";
import { formatIstTime, readApiError } from "@/lib/format";

interface AppointmentRow {
  id: string;
  publicRef: string;
  status: string;
  appointmentAt: string | null;
  checkedInAt: string | null;
  latenessState: "ON_TIME" | "EARLY" | "LATE" | "PENDING" | "CANCELLED";
  patient: { publicCode: string; displayName: string };
  steps: Array<{ id: string; testType: { code: string } }>;
}

export default function AppointmentsPage() {
  const [items, setItems] = useState<AppointmentRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [meta, setMeta] = useState<{ grace: number; early: number; now: string }>({
    grace: 15,
    early: 15,
    now: "",
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "success" | "error"; message: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch(`/api/appointments?page=${page}&pageSize=25`, {
        cache: "no-store",
      });
      if (!res.ok) throw new Error(await readApiError(res, "Failed to load appointments."));
      const data = (await res.json()) as {
        items: AppointmentRow[];
        operationalNow: string;
        policyGraceMinutes: number;
        policyEarlyWindowMinutes: number;
        pagination: { total: number };
      };
      setItems(data.items);
      setTotal(data.pagination.total);
      setMeta({
        grace: data.policyGraceMinutes,
        early: data.policyEarlyWindowMinutes,
        now: data.operationalNow,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load appointments.");
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAction = async (
    id: string,
    kind: "CHECK_IN" | "REBOOK_NOW" | "CANCEL",
  ) => {
    let res: Response;
    if (kind === "CHECK_IN") {
      res = await fetch(`/api/visits/${id}/check-in`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
    } else {
      res = await fetch(`/api/appointments/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: kind,
          reason:
            kind === "CANCEL"
              ? "Cancelled at reception"
              : "Rebooked to current operational time",
        }),
      });
    }
    if (!res.ok) {
      setToast({ kind: "error", message: await readApiError(res, "Action failed.") });
      return;
    }
    setToast({ kind: "success", message: `Appointment updated (${kind.replace("_", " ")}).` });
    await load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Appointments
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {total} scheduled visits · Early window: {meta.early}m · Late grace: {meta.grace}m (past grace converts to walk-in priority).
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

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-blue-600" />
            <CardTitle>Operating Day Schedule</CardTitle>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <span className="tabular-nums">Page {page}</span>
            <Button
              variant="outline"
              size="sm"
              disabled={page * 25 >= total}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <LoadingState />
          ) : error ? (
            <div className="p-5">
              <ErrorBanner message={error} onRetry={() => void load()} />
            </div>
          ) : items.length === 0 ? (
            <div className="p-5">
              <EmptyState title="No appointments found" description="Create an appointment visit from Patients & Visits." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3">Ref / Patient</th>
                    <th className="px-4 py-3">Slot</th>
                    <th className="px-4 py-3">Check-In</th>
                    <th className="px-4 py-3">Adherence</th>
                    <th className="px-4 py-3">Steps</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold text-slate-900">{row.publicRef}</p>
                        <p className="text-[11px] text-slate-500">
                          {row.patient.displayName} ({row.patient.publicCode})
                        </p>
                      </td>
                      <td className="tabular-nums px-4 py-3 font-medium text-slate-800">
                        {formatIstTime(row.appointmentAt)}
                      </td>
                      <td className="tabular-nums px-4 py-3 text-slate-600">
                        {row.checkedInAt ? formatIstTime(row.checkedInAt) : "Not yet"}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          tone={
                            row.latenessState === "ON_TIME"
                              ? "emerald"
                              : row.latenessState === "LATE"
                                ? "amber"
                                : row.latenessState === "EARLY"
                                  ? "blue"
                                  : row.latenessState === "CANCELLED"
                                    ? "rose"
                                    : "neutral"
                          }
                        >
                          {row.latenessState === "LATE"
                            ? "Late → Walk-in"
                            : row.latenessState}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {row.steps.map((s) => s.testType.code).join(", ")}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {row.status !== "CANCELLED" && row.status !== "COMPLETED" ? (
                          <div className="inline-flex gap-1.5">
                            {row.status === "REGISTERED" ? (
                              <Button
                                size="sm"
                                variant="teal"
                                onClick={() => void handleAction(row.id, "CHECK_IN")}
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                Check In
                              </Button>
                            ) : null}
                            {row.latenessState === "LATE" ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => void handleAction(row.id, "REBOOK_NOW")}
                              >
                                Rebook Now
                              </Button>
                            ) : null}
                            <Button
                              size="sm"
                              variant="dangerOutline"
                              onClick={() => void handleAction(row.id, "CANCEL")}
                            >
                              <XCircle className="h-3 w-3" />
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <span className="text-slate-400">{row.status}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
