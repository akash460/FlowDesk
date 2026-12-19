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
      if (!res.ok) throw new Error(await readApiError(res, "Could not load appointments."));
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
      setError(err instanceof Error ? err.message : "Could not load appointments.");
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
              : "Rebooked to current time",
        }),
      });
    }
    if (!res.ok) {
      setToast({ kind: "error", message: await readApiError(res, "Could not update appointment.") });
      return;
    }
    const msg =
      kind === "CHECK_IN"
        ? "Patient checked in."
        : kind === "REBOOK_NOW"
          ? "Appointment rebooked to now."
          : "Appointment cancelled.";
    setToast({ kind: "success", message: msg });
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight text-slate-900">
            Appointments
          </h1>
          <p className="mt-1 text-[14px] text-slate-500">
            {total} scheduled visits · Patients arriving more than {meta.grace} min late join fairly as walk-ins.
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
        <CardHeader className="flex-wrap">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-blue-600" />
            <CardTitle>Today&apos;s schedule</CardTitle>
          </div>
          <div className="flex items-center gap-2 text-[13px] text-slate-600">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <span className="tabular-nums px-1">Page {page}</span>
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
            <LoadingState label="Loading appointments..." />
          ) : error ? (
            <div className="p-6">
              <ErrorBanner message={error} onRetry={() => void load()} />
            </div>
          ) : items.length === 0 ? (
            <div className="p-6">
              <EmptyState title="No appointments today" description="Create an appointment from the Patients page." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-3.5">Patient</th>
                    <th className="px-5 py-3.5">Booked time</th>
                    <th className="px-5 py-3.5">Checked in</th>
                    <th className="px-5 py-3.5">Arrival status</th>
                    <th className="px-5 py-3.5">Services</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[13.5px]">
                  {items.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/60">
                      <td className="whitespace-nowrap px-5 py-3.5">
                        <p className="font-semibold text-slate-900">{row.patient.displayName}</p>
                        <p className="text-xs text-slate-500">{row.publicRef}</p>
                      </td>
                      <td className="tabular-nums whitespace-nowrap px-5 py-3.5 font-medium text-slate-800">
                        {formatIstTime(row.appointmentAt)}
                      </td>
                      <td className="tabular-nums whitespace-nowrap px-5 py-3.5 text-slate-600">
                        {row.checkedInAt ? formatIstTime(row.checkedInAt) : "Not yet"}
                      </td>
                      <td className="px-5 py-3.5">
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
                            ? "Late (walk-in)"
                            : row.latenessState === "ON_TIME"
                              ? "On time"
                              : row.latenessState === "EARLY"
                                ? "Arrived early"
                                : row.latenessState === "CANCELLED"
                                  ? "Cancelled"
                                  : "Expected"}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">
                        {row.steps.map((s) => s.testType.code).join(", ")}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        {row.status !== "CANCELLED" && row.status !== "COMPLETED" ? (
                          <div className="inline-flex gap-1.5">
                            {row.status === "REGISTERED" ? (
                              <Button
                                size="sm"
                                variant="teal"
                                onClick={() => void handleAction(row.id, "CHECK_IN")}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Check in
                              </Button>
                            ) : null}
                            {row.latenessState === "LATE" ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => void handleAction(row.id, "REBOOK_NOW")}
                              >
                                Rebook now
                              </Button>
                            ) : null}
                            <Button
                              size="sm"
                              variant="dangerOutline"
                              onClick={() => void handleAction(row.id, "CANCEL")}
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              Cancel
                            </Button>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">
                            {row.status === "COMPLETED" ? "Done" : "Cancelled"}
                          </span>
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
