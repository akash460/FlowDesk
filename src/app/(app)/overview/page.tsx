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
import { formatIstTime, readApiError } from "@/lib/format";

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
      if (!res.ok) throw new Error(await readApiError(res, "Failed to load overview."));
      setData((await res.json()) as OverviewData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load overview.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  if (loading) return <LoadingState label="Loading live operations overview..." />;
  if (error || !data) {
    return <ErrorBanner message={error ?? "No overview data available."} onRetry={() => void load()} />;
  }

  const k = data.kpis;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Operations Overview
            </h1>
            {data.clock.mode === "DEMO" ? (
              <Badge tone="amber">SIMULATED · {formatIstTime(data.clock.operationalNow)}</Badge>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Live metrics computed from stored PostgreSQL records ({data.clock.dayKey} IST).
          </p>
        </div>
        <div className="flex items-center gap-2">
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

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Visits today",
            value: k.visitsToday,
            sub: `${k.completed} completed · ${k.cancelledVisits} cancelled`,
            icon: Users,
            accent: "text-blue-600 bg-blue-50",
          },
          {
            label: "Waiting & ready",
            value: k.waitingReady,
            sub: `${k.blocked} blocked on prerequisites`,
            icon: Clock,
            accent: "text-teal-700 bg-teal-50",
          },
          {
            label: "Avg / Longest wait",
            value: `${k.avgCurrentWaitMinutes}m`,
            sub: `Longest eligible wait: ${k.longestCurrentWaitMinutes}m`,
            icon: AlertTriangle,
            accent:
              k.longestCurrentWaitMinutes >= 90
                ? "text-rose-600 bg-rose-50"
                : "text-amber-700 bg-amber-50",
          },
          {
            label: "Doctors & stations ready",
            value: `${k.doctorsAvailable}/${k.doctorsTotal} · ${k.stationsAvailable}/${k.stationsTotal}`,
            sub: `${k.openDisruptionsCount} open disruption(s) · ${k.urgentActive} urgent`,
            icon: Stethoscope,
            accent: "text-indigo-600 bg-indigo-50",
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.label}>
              <CardContent className="p-5">
                <div className="flex items-start justify-between">
                  <p className="text-xs font-medium text-slate-500">{card.label}</p>
                  <div className={`flex h-8 w-8 items-center justify-center rounded-lg ${card.accent}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                </div>
                <p className="tabular-nums mt-2 text-2xl font-semibold tracking-tight text-slate-900">
                  {card.value}
                </p>
                <p className="mt-1 text-xs text-slate-500">{card.sub}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Disruption Strip */}
      {data.openDisruptions.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-rose-200 bg-rose-50/80 px-5 py-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
            <div>
              <p className="text-sm font-semibold text-rose-900">
                {data.openDisruptions.length} active resource disruption(s)
              </p>
              <p className="mt-0.5 text-xs text-rose-700">
                {data.openDisruptions
                  .map(
                    (d) =>
                      `${d.name} (${d.status}${d.until ? ` until ${formatIstTime(d.until)}` : ""})`,
                  )
                  .join(" · ")}
              </p>
            </div>
          </div>
          <Link href="/resources">
            <Button variant="dangerOutline" size="sm">
              Review rerouting
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </div>
      ) : null}

      {/* Main Analytics + Activity */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Ready Queue Count by Service Type</CardTitle>
            <Link href="/insights" className="text-xs font-medium text-blue-600 hover:underline">
              Manager insights →
            </Link>
          </CardHeader>
          <CardContent>
            {data.queueByTest.length === 0 ? (
              <EmptyState
                title="No ready tasks waiting"
                description="All checked-in eligible tasks are either active, blocked on prerequisites, or completed."
              />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.queueByTest} margin={{ top: 10, right: 16, left: -12, bottom: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="code" tick={{ fontSize: 11, fill: "#475569" }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#475569" }} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: "10px",
                        border: "1px solid #e2e8f0",
                        fontSize: "12px",
                      }}
                    />
                    <Bar dataKey="count" name="Waiting tasks" fill="#2563eb" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Recent Operational Events</CardTitle>
            <Link href="/activity" className="text-xs font-medium text-blue-600 hover:underline">
              Full log →
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {data.recentEvents.length === 0 ? (
              <div className="p-5">
                <EmptyState title="No events yet" description="Actions taken in FlowDesk appear here with dual timestamps." />
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.recentEvents.slice(0, 7).map((ev) => (
                  <li key={ev.id} className="px-5 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800">
                        {ev.eventType.replaceAll("_", " ")}
                      </span>
                      <span className="tabular-nums text-[11px] text-slate-400">
                        {formatIstTime(ev.occurredAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                      {ev.reason ?? ev.entityType} · {ev.actorName}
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
