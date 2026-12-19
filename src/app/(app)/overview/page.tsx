"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  RefreshCw,
  Stethoscope,
  Users,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, ErrorBanner, LoadingState } from "@/components/ui/states";
import {
  formatEventLabel,
  formatFriendlyDay,
  formatIstTime,
  readApiError,
} from "@/lib/format";

interface OverviewData {
  clock: {
    mode: "REAL" | "DEMO";
    dayKey: string;
    operationalNow: string;
    snapshotName: string | null;
  };
  kpis: {
    visitsToday: number;
    waitingReady: number;
    blocked: number;
    calledOrInProgress: number;
    completed: number;
    urgentActive: number;
    noShows: number;
    cancelledVisits: number;
    avgCurrentWaitMinutes: number;
    longestCurrentWaitMinutes: number;
    doctorsAvailable: number;
    doctorsTotal: number;
    stationsAvailable: number;
    stationsTotal: number;
    openDisruptionsCount: number;
  };
  openDisruptions: Array<{
    id: string;
    code: string;
    name: string;
    category: string;
    status: string;
    reason: string | null;
    until: string | null;
  }>;
  queueByTest: Array<{ code: string; name: string; count: number }>;
  recentEvents: Array<{
    id: string;
    eventType: string;
    entityType: string;
    reason: string | null;
    actorName: string;
    actorRole: string;
    occurredAt: string;
    recordedAt: string;
  }>;
}

export default function OverviewPage() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch("/api/overview", { cache: "no-store" });
      if (!res.ok) throw new Error(await readApiError(res, "Could not load today's overview."));
      setData((await res.json()) as OverviewData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load today's overview.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  if (loading) return <LoadingState label="Loading today's clinic summary..." />;
  if (error || !data) {
    return <ErrorBanner message={error ?? "Overview is unavailable right now."} onRetry={() => void load()} />;
  }

  const k = data.kpis;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[24px] font-semibold tracking-tight text-slate-900">
              Today&apos;s Overview
            </h1>
            {data.clock.mode === "DEMO" ? (
              <Badge tone="amber">Demo clock · {formatIstTime(data.clock.operationalNow)}</Badge>
            ) : null}
          </div>
          <p className="mt-1 text-[14px] text-slate-500">
            {formatFriendlyDay(data.clock.dayKey)} · A quick view of patients, waiting times, and free rooms.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
          <Link href="/queue">
            <Button size="sm">
              Open Live Queue
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Total visits today",
            value: k.visitsToday,
            sub: `${k.completed} finished · ${k.cancelledVisits} cancelled`,
            icon: Users,
            accent: "text-blue-600 bg-blue-50",
          },
          {
            label: "Ready to be called",
            value: k.waitingReady,
            sub: `${k.blocked} waiting on earlier tests`,
            icon: Clock,
            accent: "text-teal-700 bg-teal-50",
          },
          {
            label: "Average wait",
            value: `${k.avgCurrentWaitMinutes} min`,
            sub: `Longest current wait: ${k.longestCurrentWaitMinutes} min`,
            icon: AlertTriangle,
            accent:
              k.longestCurrentWaitMinutes >= 90
                ? "text-rose-600 bg-rose-50"
                : "text-amber-700 bg-amber-50",
          },
          {
            label: "Doctors & rooms free",
            value: `${k.doctorsAvailable}/${k.doctorsTotal} · ${k.stationsAvailable}/${k.stationsTotal}`,
            sub:
              k.openDisruptionsCount > 0
                ? `${k.openDisruptionsCount} delayed or offline`
                : "Everything running normally",
            icon: Stethoscope,
            accent: "text-indigo-600 bg-indigo-50",
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.label}>
              <CardContent className="p-5">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[13px] font-medium text-slate-600">{card.label}</p>
                  <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${card.accent}`}>
                    <Icon className="h-[18px] w-[18px]" />
                  </div>
                </div>
                <p className="tabular-nums mt-2.5 text-[28px] font-semibold leading-tight tracking-tight text-slate-900">
                  {card.value}
                </p>
                <p className="mt-1.5 text-[12.5px] text-slate-500">{card.sub}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Disruption Notice */}
      {data.openDisruptions.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50/70 px-5 py-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="text-[14px] font-semibold text-amber-950">
                {data.openDisruptions.length} doctor or room temporarily unavailable
              </p>
              <p className="mt-0.5 text-[13px] text-amber-800">
                {data.openDisruptions
                  .map(
                    (d) =>
                      `${d.name} (${d.status === "DOWN" ? "Offline" : "Delayed"}${d.until ? ` until ${formatIstTime(d.until)}` : ""})`,
                  )
                  .join(" · ")}
              </p>
            </div>
          </div>
          <Link href="/resources">
            <Button variant="outline" size="sm">
              Move waiting patients
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      ) : null}

      {/* Chart + Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Patients waiting by service</CardTitle>
            <Link href="/insights" className="text-[13px] font-medium text-blue-600 hover:underline">
              See full insights →
            </Link>
          </CardHeader>
          <CardContent>
            {data.queueByTest.length === 0 ? (
              <EmptyState
                title="No one is waiting right now"
                description="All checked-in patients are currently with staff, waiting for earlier tests, or finished."
              />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.queueByTest} margin={{ top: 8, right: 12, left: -12, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                    <XAxis dataKey="code" tick={{ fontSize: 12, fill: "#475569" }} axisLine={{ stroke: "#e2e8f0" }} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#475569" }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: "12px",
                        border: "1px solid #e2e8f0",
                        fontSize: "13px",
                        boxShadow: "0 4px 12px rgba(15,23,42,0.06)",
                      }}
                    />
                    <Bar dataKey="count" name="Waiting patients" fill="#3b82f6" radius={[6, 6, 0, 0]} maxBarSize={44} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Latest activity</CardTitle>
            <Link href="/activity" className="text-[13px] font-medium text-blue-600 hover:underline">
              View all →
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {data.recentEvents.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="Nothing logged yet"
                  description="Calls, check-ins, and updates will appear here automatically."
                />
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.recentEvents.slice(0, 6).map((ev) => (
                  <li key={ev.id} className="px-6 py-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13.5px] font-medium text-slate-900">
                        {formatEventLabel(ev.eventType)}
                      </span>
                      <span className="tabular-nums shrink-0 text-xs text-slate-500">
                        {formatIstTime(ev.occurredAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-[12.5px] text-slate-500">
                      {ev.actorName.split(" (")[0]}
                      {ev.reason ? ` · ${ev.reason}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
