"use client";

import { useCallback, useEffect, useState } from "react";
import { BarChart3, Play, RefreshCw, Sparkles } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useStaff } from "@/components/auth/StaffContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorBanner, LoadingState } from "@/components/ui/states";
import { formatIstTime, readApiError } from "@/lib/format";

interface IdleBreakdown {
  resourceCode: string;
  resourceName: string;
  busyMinutes: number;
  avoidableIdleMinutes: number;
  capabilityMismatchMinutes: number;
  dependencyBlockedMinutes: number;
  patientUnavailableMinutes: number;
  downOrDelayedMinutes: number;
  noDemandMinutes: number;
  utilizationPercent: number;
}

interface ServiceMetric {
  code: string;
  name: string;
  expectedDurationMinutes: number;
  completedCount: number;
  meanActualDurationMinutes: number | null;
  waitingCount: number;
  meanWaitMinutes: number;
  maxWaitMinutes: number;
}

interface InsightsPayload {
  clock: { mode: "REAL" | "DEMO"; operationalNow: string };
  headline: string;
  totalAvoidableIdleMinutes: number;
  breakdowns: IdleBreakdown[];
  serviceMetrics: ServiceMetric[];
  suggestions: string[];
  dataBasis: string;
}

interface ComparisonSummary {
  policy: "FIFO" | "FLOWDESK";
  meanWaitMinutes: number;
  medianWaitMinutes: number;
  p90WaitMinutes: number;
  maxWaitMinutes: number;
  prolongedWaitCount: number;
  completedTasks: number;
  totalTasks: number;
  utilizationPercent: number;
  disclaimer: string;
}

export default function InsightsPage() {
  const { demoMode } = useStaff();
  const [data, setData] = useState<InsightsPayload | null>(null);
  const [comparison, setComparison] = useState<{
    fifo: ComparisonSummary;
    flowdesk: ComparisonSummary;
  } | null>(null);
  const [runningSim, setRunningSim] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch("/api/insights", { cache: "no-store" });
      if (!res.ok) throw new Error(await readApiError(res, "Failed to load manager insights."));
      setData((await res.json()) as InsightsPayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load insights.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRunComparison = async () => {
    setRunningSim(true);
    try {
      const res = await fetch("/api/simulation/comparison", { method: "POST" });
      if (!res.ok) throw new Error(await readApiError(res, "Simulation run failed."));
      const result = (await res.json()) as {
        fifo: ComparisonSummary;
        flowdesk: ComparisonSummary;
      };
      setComparison(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Simulation failed.");
    } finally {
      setRunningSim(false);
    }
  };

  if (loading) return <LoadingState label="Computing avoidable idle minutes from EventLog..." />;
  if (error || !data) return <ErrorBanner message={error ?? "Insights unavailable."} onRetry={() => void load()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Manager Insights
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Computed through {formatIstTime(data.clock.operationalNow)} IST from recorded PostgreSQL events.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()}>
          <RefreshCw className="h-3.5 w-3.5" />
          Recompute
        </Button>
      </div>

      {/* Headline Metric */}
      <Card className="border-blue-200 bg-gradient-to-r from-[#0f172a] to-slate-800 text-white">
        <CardContent className="p-6">
          <p className="text-xs font-medium uppercase tracking-wider text-teal-300">
            Avoidable Idle Minutes (Computed)
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
            {data.headline}
          </p>
          <p className="mt-2 text-xs text-slate-300">{data.dataBasis}</p>
        </CardContent>
      </Card>

      {/* Stacked Root Cause Chart */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-blue-600" />
            <CardTitle>Resource Time &amp; Idle Root-Cause Breakdown (minutes)</CardTitle>
          </div>
          <Badge tone="neutral">Stacked per resource</Badge>
        </CardHeader>
        <CardContent>
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.breakdowns}
                margin={{ top: 10, right: 16, left: -8, bottom: 28 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="resourceCode" tick={{ fontSize: 10, fill: "#475569" }} angle={-35} textAnchor="end" height={52} />
                <YAxis tick={{ fontSize: 11, fill: "#475569" }} />
                <Tooltip contentStyle={{ borderRadius: "10px", fontSize: "12px" }} />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Bar dataKey="busyMinutes" name="Busy" stackId="a" fill="#2563eb" />
                <Bar dataKey="avoidableIdleMinutes" name="Avoidable idle" stackId="a" fill="#e11d48" />
                <Bar dataKey="downOrDelayedMinutes" name="Down / delayed" stackId="a" fill="#f59e0b" />
                <Bar dataKey="capabilityMismatchMinutes" name="Capability mismatch" stackId="a" fill="#6366f1" />
                <Bar dataKey="dependencyBlockedMinutes" name="Dependency blocked" stackId="a" fill="#0d9488" />
                <Bar dataKey="noDemandMinutes" name="No demand" stackId="a" fill="#cbd5e1" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Rule-Based Suggestions */}
      {data.suggestions.length > 0 ? (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-teal-600" />
              <CardTitle>Rule-Based Bottleneck Suggestions</CardTitle>
            </div>
            <Badge tone="teal">Deterministic rules · No AI guesses</Badge>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm text-slate-700">
              {data.suggestions.map((s) => (
                <li key={s} className="rounded-lg border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs">
                  {s}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {/* Service Analytics Table */}
      <Card>
        <CardHeader>
          <CardTitle>Service Queue Wait &amp; Observed Duration</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-3">Service</th>
                  <th className="px-4 py-3">Configured (m)</th>
                  <th className="px-4 py-3">Observed Mean (m)</th>
                  <th className="px-4 py-3">Completed</th>
                  <th className="px-4 py-3">Waiting Now</th>
                  <th className="px-4 py-3">Mean / Max Wait (m)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {data.serviceMetrics.map((m) => (
                  <tr key={m.code}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      {m.name} <span className="font-mono text-[11px] text-slate-400">({m.code})</span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{m.expectedDurationMinutes}</td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {m.meanActualDurationMinutes ?? "Limited history"}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{m.completedCount}</td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">{m.waitingCount}</td>
                    <td className="px-4 py-2.5 text-slate-700">
                      {m.meanWaitMinutes} / {m.maxWaitMinutes}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* FIFO vs FlowDesk Comparison (Bonus P2 — DEMO_MODE only) */}
      {demoMode ? (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>FIFO vs FlowDesk Simulation Comparison (Bonus)</CardTitle>
              <p className="mt-0.5 text-xs text-slate-500">
                Runs the identical 500-patient deterministic fixture through both policies and saves to <code>SimulationRun</code>.
              </p>
            </div>
            <Button size="sm" disabled={runningSim} onClick={() => void handleRunComparison()}>
              <Play className="h-3.5 w-3.5" />
              {runningSim ? "Running simulation..." : "Run Comparison"}
            </Button>
          </CardHeader>
          <CardContent>
            {!comparison ? (
              <p className="text-xs text-slate-500">
                Click &ldquo;Run Comparison&rdquo; to execute the live pure-engine simulation and report actual results (including any trade-offs).
              </p>
            ) : (
              <div className="space-y-3">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] border-collapse text-left text-xs tabular-nums">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase text-slate-500">
                        <th className="px-4 py-2.5">Metric</th>
                        <th className="px-4 py-2.5">Operational FIFO</th>
                        <th className="px-4 py-2.5">FlowDesk</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr>
                        <td className="px-4 py-2">Completed / Total tasks</td>
                        <td className="px-4 py-2">{comparison.fifo.completedTasks} / {comparison.fifo.totalTasks}</td>
                        <td className="px-4 py-2">{comparison.flowdesk.completedTasks} / {comparison.flowdesk.totalTasks}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2">Mean wait (min)</td>
                        <td className="px-4 py-2">{comparison.fifo.meanWaitMinutes}</td>
                        <td className="px-4 py-2">{comparison.flowdesk.meanWaitMinutes}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2">Median wait (min)</td>
                        <td className="px-4 py-2">{comparison.fifo.medianWaitMinutes}</td>
                        <td className="px-4 py-2">{comparison.flowdesk.medianWaitMinutes}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2">90th percentile wait (min)</td>
                        <td className="px-4 py-2">{comparison.fifo.p90WaitMinutes}</td>
                        <td className="px-4 py-2">{comparison.flowdesk.p90WaitMinutes}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2 font-medium">Maximum wait (min)</td>
                        <td className="px-4 py-2 font-semibold">{comparison.fifo.maxWaitMinutes}</td>
                        <td className="px-4 py-2 font-semibold">{comparison.flowdesk.maxWaitMinutes}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2 font-medium">Prolonged waits (≥90 min)</td>
                        <td className="px-4 py-2 font-semibold">{comparison.fifo.prolongedWaitCount}</td>
                        <td className="px-4 py-2 font-semibold">{comparison.flowdesk.prolongedWaitCount}</td>
                      </tr>
                      <tr>
                        <td className="px-4 py-2">Resource utilisation (%)</td>
                        <td className="px-4 py-2">{comparison.fifo.utilizationPercent}%</td>
                        <td className="px-4 py-2">{comparison.flowdesk.utilizationPercent}%</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                  {comparison.flowdesk.disclaimer}
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
