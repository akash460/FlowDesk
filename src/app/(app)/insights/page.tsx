"use client";

import { useCallback, useEffect, useState } from "react";
import { BarChart3, Lightbulb, Play, RefreshCw } from "lucide-react";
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
      if (!res.ok) throw new Error(await readApiError(res, "Could not load insights."));
      setData((await res.json()) as InsightsPayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load insights.");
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
      if (!res.ok) throw new Error(await readApiError(res, "Could not run comparison."));
      const result = (await res.json()) as {
        fifo: ComparisonSummary;
        flowdesk: ComparisonSummary;
      };
      setComparison(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not run comparison.");
    } finally {
      setRunningSim(false);
    }
  };

  if (loading) return <LoadingState label="Preparing clinic insights..." />;
  if (error || !data) return <ErrorBanner message={error ?? "Insights unavailable."} onRetry={() => void load()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight text-slate-900">
            Insights
          </h1>
          <p className="mt-1 text-[14px] text-slate-500">
            Summary of today&apos;s flow through {formatIstTime(data.clock.operationalNow)}.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      {/* Airy Calm Headline Card */}
      <Card className="border-rose-200/70 bg-rose-50/40">
        <CardContent className="p-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-rose-700">
            Free room time while patients waited
          </p>
          <p className="tabular-nums mt-2 text-[26px] font-semibold leading-snug tracking-tight text-slate-900">
            {data.totalAvoidableIdleMinutes} minutes of open capacity could have seen waiting patients.
          </p>
          <p className="mt-2 text-[13px] text-slate-600">
            Based on today&apos;s recorded clinic activity — helps managers spot whether delays came from late doctors, offline machines, or uncalled queues.
          </p>
        </CardContent>
      </Card>

      {/* Stacked Breakdown Chart */}
      <Card>
        <CardHeader className="flex-wrap">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-blue-600" />
            <CardTitle>How each doctor &amp; room spent time (minutes)</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.breakdowns}
                margin={{ top: 10, right: 16, left: -8, bottom: 32 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                <XAxis
                  dataKey="resourceCode"
                  tick={{ fontSize: 11, fill: "#475569" }}
                  angle={-35}
                  textAnchor="end"
                  height={56}
                  axisLine={{ stroke: "#e2e8f0" }}
                  tickLine={false}
                />
                <YAxis tick={{ fontSize: 12, fill: "#475569" }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    borderRadius: "12px",
                    border: "1px solid #e2e8f0",
                    fontSize: "13px",
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: "12.5px", paddingTop: "10px" }}
                  formatter={(value) => (
                    <span className="text-slate-700">{value}</span>
                  )}
                />
                <Bar isAnimationActive={false} dataKey="busyMinutes" name="With patient" stackId="a" fill="#3b82f6" />
                <Bar isAnimationActive={false} dataKey="avoidableIdleMinutes" name="Free while patients waited" stackId="a" fill="#fb7185" />
                <Bar isAnimationActive={false} dataKey="downOrDelayedMinutes" name="Away or offline" stackId="a" fill="#fbbf24" />
                <Bar isAnimationActive={false} dataKey="capabilityMismatchMinutes" name="Different service" stackId="a" fill="#a78bfa" />
                <Bar isAnimationActive={false} dataKey="dependencyBlockedMinutes" name="Waiting on earlier test" stackId="a" fill="#2dd4bf" />
                <Bar isAnimationActive={false} dataKey="noDemandMinutes" name="No patients waiting" stackId="a" fill="#94a3b8" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Helpful Suggestions */}
      {data.suggestions.length > 0 ? (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-teal-600" />
              <CardTitle>What to look at next</CardTitle>
            </div>
            <Badge tone="teal">Based on today&apos;s flow</Badge>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2.5">
              {data.suggestions.map((s) => (
                <li
                  key={s}
                  className="rounded-xl bg-slate-50 px-4 py-3 text-[13.5px] leading-relaxed text-slate-700"
                >
                  {s}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {/* Service Table */}
      <Card>
        <CardHeader>
          <CardTitle>Wait times by service</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3.5">Service</th>
                  <th className="px-5 py-3.5">Typical time (min)</th>
                  <th className="px-5 py-3.5">Observed avg (min)</th>
                  <th className="px-5 py-3.5">Finished</th>
                  <th className="px-5 py-3.5">Waiting now</th>
                  <th className="px-5 py-3.5">Avg / Longest wait</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[13.5px] tabular-nums">
                {data.serviceMetrics.map((m) => (
                  <tr key={m.code}>
                    <td className="px-5 py-3 font-medium text-slate-900">{m.name}</td>
                    <td className="px-5 py-3 text-slate-600">{m.expectedDurationMinutes}</td>
                    <td className="px-5 py-3 text-slate-600">
                      {m.meanActualDurationMinutes ?? "Early data"}
                    </td>
                    <td className="px-5 py-3 text-slate-600">{m.completedCount}</td>
                    <td className="px-5 py-3 font-semibold text-slate-900">{m.waitingCount}</td>
                    <td className="px-5 py-3 text-slate-700">
                      {m.meanWaitMinutes} / {m.maxWaitMinutes} min
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* First-Come vs FlowDesk Comparison */}
      {demoMode ? (
        <Card>
          <CardHeader className="flex-wrap">
            <div>
              <CardTitle>Compare simple first-come queue vs FlowDesk</CardTitle>
              <p className="mt-0.5 text-[13px] text-slate-500">
                Runs the same 500-patient sample day through both rules so you can see real trade-offs honestly.
              </p>
            </div>
            <Button size="sm" disabled={runningSim} onClick={() => void handleRunComparison()}>
              <Play className="h-3.5 w-3.5" />
              {runningSim ? "Running..." : "Run comparison"}
            </Button>
          </CardHeader>
          <CardContent>
            {!comparison ? (
              <p className="text-[13.5px] text-slate-500">
                Click &ldquo;Run comparison&rdquo; to compare average wait, longest wait, and patients waiting over 90 minutes.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[520px] border-collapse text-left text-[13.5px] tabular-nums">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                        <th className="px-5 py-3">Measure</th>
                        <th className="px-5 py-3">First-come (FIFO)</th>
                        <th className="px-5 py-3">FlowDesk</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      <tr>
                        <td className="px-5 py-2.5">Services completed</td>
                        <td className="px-5 py-2.5">{comparison.fifo.completedTasks} / {comparison.fifo.totalTasks}</td>
                        <td className="px-5 py-2.5">{comparison.flowdesk.completedTasks} / {comparison.flowdesk.totalTasks}</td>
                      </tr>
                      <tr>
                        <td className="px-5 py-2.5">Average wait</td>
                        <td className="px-5 py-2.5">{comparison.fifo.meanWaitMinutes} min</td>
                        <td className="px-5 py-2.5">{comparison.flowdesk.meanWaitMinutes} min</td>
                      </tr>
                      <tr>
                        <td className="px-5 py-2.5">Typical (median) wait</td>
                        <td className="px-5 py-2.5">{comparison.fifo.medianWaitMinutes} min</td>
                        <td className="px-5 py-2.5">{comparison.flowdesk.medianWaitMinutes} min</td>
                      </tr>
                      <tr>
                        <td className="px-5 py-2.5 font-medium">Longest wait</td>
                        <td className="px-5 py-2.5 font-semibold">{comparison.fifo.maxWaitMinutes} min</td>
                        <td className="px-5 py-2.5 font-semibold text-emerald-700">{comparison.flowdesk.maxWaitMinutes} min</td>
                      </tr>
                      <tr>
                        <td className="px-5 py-2.5 font-medium">Waits over 90 min</td>
                        <td className="px-5 py-2.5 font-semibold">{comparison.fifo.prolongedWaitCount}</td>
                        <td className="px-5 py-2.5 font-semibold text-amber-700">{comparison.flowdesk.prolongedWaitCount}</td>
                      </tr>
                      <tr>
                        <td className="px-5 py-2.5">Room usage</td>
                        <td className="px-5 py-2.5">{comparison.fifo.utilizationPercent}%</td>
                        <td className="px-5 py-2.5">{comparison.flowdesk.utilizationPercent}%</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <p className="rounded-xl bg-amber-50/80 px-4 py-2.5 text-xs text-amber-900">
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
