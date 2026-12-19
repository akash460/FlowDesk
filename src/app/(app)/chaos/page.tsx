"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  FastForward,
  Flame,
  GitBranch,
  RotateCcw,
  Timer,
  Users,
  Wrench,
} from "lucide-react";
import { useStaff } from "@/components/auth/StaffContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorBanner, FeedbackToast, LoadingState } from "@/components/ui/states";
import { formatIstDateTime, readApiError } from "@/lib/format";

interface SimState {
  mode: "REAL" | "DEMO";
  dayKey: string;
  operationalNow: string;
  activeRunId: string | null;
  snapshotName: string | null;
}

const SCENARIO_CARDS = [
  {
    id: "BURST_15",
    title: "15 walk-ins arrive suddenly",
    desc: "Tests how the queue and wait estimates handle a busy morning rush.",
    icon: Users,
    buttonLabel: "Add 15 walk-ins",
  },
  {
    id: "DOCTOR_DELAY_45",
    title: "Doctor is 45 min late",
    desc: "Marks Dr. Priya Deshmukh late so you can move her waiting patients.",
    icon: Clock,
    buttonLabel: "Delay Dr. Priya",
  },
  {
    id: "STATION_OUTAGE_60",
    title: "Machine offline for 1 hour",
    desc: "Closes Ultrasound 1 so patients can be moved to Ultrasound 2.",
    icon: Wrench,
    buttonLabel: "Close Ultrasound 1",
  },
  {
    id: "OVERRUN_15_TO_40",
    title: "Long test (15 min took 40)",
    desc: "Records a slower Ultrasound visit so future wait estimates adjust honestly.",
    icon: Timer,
    buttonLabel: "Simulate long test",
  },
  {
    id: "NO_SHOW_AND_RETURN",
    title: "Patient missed call & returned",
    desc: "Adds a missed-call patient ready to be placed back with fair wait credit.",
    icon: RotateCcw,
    buttonLabel: "Add missed-call case",
  },
  {
    id: "PROLONGED_WAIT_90",
    title: "Walk-in waited 92 min",
    desc: "Shows how long-waiting patients automatically move up to prevent unfair delays.",
    icon: AlertTriangle,
    buttonLabel: "Add 92-min waiter",
  },
  {
    id: "EARLY_ARRIVAL",
    title: "Patient arrives 1 hr 45m early",
    desc: "Keeps very early appointments from jumping ahead of patients who are due now.",
    icon: FastForward,
    buttonLabel: "Add early arrival",
  },
  {
    id: "LATE_ARRIVAL",
    title: "Patient arrives 45 min late",
    desc: "Switches a late appointment to walk-in order from when they actually check in.",
    icon: Clock,
    buttonLabel: "Add late arrival",
  },
  {
    id: "MULTI_TEST_DEMO",
    title: "Multi-test visit order",
    desc: "Adds Blood test + Ultrasound before a Doctor visit (consultation waits until both finish).",
    icon: GitBranch,
    buttonLabel: "Add multi-test visit",
  },
] as const;

export default function ChaosPanelPage() {
  const { staff } = useStaff();
  const [simState, setSimState] = useState<SimState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const [urgentReason, setUrgentReason] = useState("Doctor requested immediate review");

  const canUrgent = Boolean(
    staff && (staff.role === "DOCTOR" || staff.role === "MANAGER") && staff.canAssignUrgency,
  );

  const loadState = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch("/api/simulation/state", { cache: "no-store" });
      if (res.status === 404) {
        throw new Error("Test Scenarios are only available in demo mode.");
      }
      if (!res.ok) throw new Error(await readApiError(res, "Could not load test clock."));
      setSimState((await res.json()) as SimState);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Test scenarios unavailable.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const handleAdvance = async (minutes: 5 | 15 | 30) => {
    setBusy(`clock-${minutes}`);
    try {
      const res = await fetch("/api/simulation/clock/advance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ minutes }),
      });
      if (!res.ok) throw new Error(await readApiError(res, "Could not move clock."));
      const data = (await res.json()) as {
        operationalNow: string;
        transitionsApplied: number;
      };
      setToast({
        kind: "success",
        message: `Clock moved forward +${minutes} min (${data.transitionsApplied} automatic update(s)). Your login and patient links remain active.`,
      });
      await loadState();
    } catch (err) {
      setToast({ kind: "error", message: err instanceof Error ? err.message : "Clock error." });
    } finally {
      setBusy(null);
    }
  };

  const handleScenario = async (scenario: string, includeReason = false) => {
    setBusy(scenario);
    try {
      const res = await fetch("/api/simulation/scenarios", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenario,
          ...(includeReason ? { reason: urgentReason.trim() } : {}),
        }),
      });
      if (!res.ok) throw new Error(await readApiError(res, "Could not run scenario."));
      const data = (await res.json()) as { summary: string };
      setToast({ kind: "success", message: data.summary });
      await loadState();
    } catch (err) {
      setToast({ kind: "error", message: err instanceof Error ? err.message : "Scenario error." });
    } finally {
      setBusy(null);
    }
  };

  const handleReset = async (snapshot: "day-start" | "midday") => {
    setBusy(`reset-${snapshot}`);
    try {
      const res = await fetch("/api/simulation/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snapshot }),
      });
      if (!res.ok) throw new Error(await readApiError(res, "Could not reset demo data."));
      setToast({
        kind: "success",
        message:
          snapshot === "day-start"
            ? "Demo reset back to 8:00 AM."
            : "Loaded midday snapshot (11:00 AM with completed visits).",
      });
      await loadState();
    } catch (err) {
      setToast({ kind: "error", message: err instanceof Error ? err.message : "Reset error." });
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <LoadingState label="Loading test scenarios..." />;
  if (error || !simState) return <ErrorBanner message={error ?? "Test scenarios disabled."} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[24px] font-semibold tracking-tight text-slate-900">
              Test Scenarios
            </h1>
            <Badge tone="amber">Demo only</Badge>
          </div>
          <p className="mt-1 text-[14px] text-slate-500">
            Try real-life clinic disruptions safely on sample data — nothing affects live records.
          </p>
        </div>
        <Link href="/queue">
          <Button variant="outline" size="sm">
            See effect on Live Queue
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </Link>
      </div>

      {toast ? (
        <FeedbackToast kind={toast.kind} message={toast.message} onDismiss={() => setToast(null)} />
      ) : null}

      {/* Demo Clock Card */}
      <Card className="border-amber-200/80 bg-amber-50/40">
        <CardHeader className="flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <Clock className="h-4 w-4" />
            </div>
            <div>
              <CardTitle>Demo clinic clock</CardTitle>
              <p className="text-[12.5px] text-slate-600">
                Fast-forward the day to test delays, missed calls, and long waits.
              </p>
            </div>
          </div>
          <p className="tabular-nums text-[22px] font-semibold text-slate-900">
            {formatIstDateTime(simState.operationalNow)}
          </p>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-4">
          <div className="flex flex-wrap gap-2">
            {([5, 15, 30] as const).map((mins) => (
              <Button
                key={mins}
                variant="secondary"
                size="sm"
                disabled={busy !== null}
                onClick={() => void handleAdvance(mins)}
              >
                +{mins} min
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={busy !== null}
              onClick={() => void handleReset("day-start")}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset to 8:00 AM
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busy !== null}
              onClick={() => void handleReset("midday")}
            >
              Load 11:00 AM sample
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Urgent Scenario */}
      <Card>
        <CardHeader className="flex-wrap">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-rose-600" />
            <CardTitle>Test an urgent case</CardTitle>
          </div>
          <Badge tone={canUrgent ? "rose" : "neutral"}>
            {canUrgent ? "Allowed for your role" : "Needs urgent access"}
          </Badge>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={urgentReason}
            onChange={(e) => setUrgentReason(e.target.value)}
            aria-label="Reason for urgent case"
            placeholder="Brief reason (required)"
            className="h-10 min-w-[260px] flex-1 rounded-xl border border-slate-200 px-3 text-sm"
          />
          <Button
            variant="danger"
            disabled={!canUrgent || urgentReason.trim().length < 5 || busy !== null}
            onClick={() => void handleScenario("URGENT_INSERT", true)}
          >
            Mark one patient urgent
          </Button>
        </CardContent>
      </Card>

      {/* Scenario Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SCENARIO_CARDS.map((sc) => {
          const Icon = sc.icon;
          return (
            <Card key={sc.id}>
              <CardContent className="flex h-full flex-col justify-between gap-4 p-5">
                <div>
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                    <Icon className="h-[18px] w-[18px]" />
                  </div>
                  <h2 className="mt-3.5 text-[14.5px] font-semibold text-slate-900">
                    {sc.title}
                  </h2>
                  <p className="mt-1 text-[13px] leading-relaxed text-slate-600">
                    {sc.desc}
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => void handleScenario(sc.id)}
                >
                  {busy === sc.id ? "Applying..." : sc.buttonLabel}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
