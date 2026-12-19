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
    title: "Burst of 15 Walk-Ins",
    desc: "Adds 15 real demo walk-in visits inside a 5-minute arrival window.",
    icon: Users,
    buttonLabel: "Add 15 Arrivals",
  },
  {
    id: "DOCTOR_DELAY_45",
    title: "Doctor Delayed 45 Min",
    desc: "Delays Dr. Priya Deshmukh (DOC-03) for 45 minutes and flags impacted consults.",
    icon: Clock,
    buttonLabel: "Delay DOC-03",
  },
  {
    id: "STATION_OUTAGE_60",
    title: "Station Outage 60 Min",
    desc: "Takes Ultrasound 1 (STN-USG-1) offline for 60 minutes; Ultrasound 2 remains reroutable.",
    icon: Wrench,
    buttonLabel: "Take USG-1 Offline",
  },
  {
    id: "OVERRUN_15_TO_40",
    title: "Procedure Overrun (15 → 40m)",
    desc: "Logs a 40-minute Ultrasound completion sample to shift rolling ETA duration estimates.",
    icon: Timer,
    buttonLabel: "Simulate Overrun",
  },
  {
    id: "NO_SHOW_AND_RETURN",
    title: "No-Show & Return (+15m)",
    desc: "Creates an expired NO_SHOW step ready for reception requeue with capped retained credit.",
    icon: RotateCcw,
    buttonLabel: "Seed No-Show Case",
  },
  {
    id: "PROLONGED_WAIT_90",
    title: "Prolonged Wait (92m Walk-In)",
    desc: "Adds a walk-in waiting 92 minutes to verify Tier 1 anti-starvation escalation.",
    icon: AlertTriangle,
    buttonLabel: "Add 92m Waiter",
  },
  {
    id: "EARLY_ARRIVAL",
    title: "Early Arrival (105m Early)",
    desc: "Adds an appointment outside the 15-minute early window (held from jumping ahead).",
    icon: FastForward,
    buttonLabel: "Add Early Appt",
  },
  {
    id: "LATE_ARRIVAL",
    title: "Late Arrival (45m Past Slot)",
    desc: "Converts a late appointment past grace into walk-in treatment from now.",
    icon: Clock,
    buttonLabel: "Add Late Appt",
  },
  {
    id: "MULTI_TEST_DEMO",
    title: "Multi-Test Dependency",
    desc: "Creates a CBC + Ultrasound → Consultation visit where consultation stays BLOCKED.",
    icon: GitBranch,
    buttonLabel: "Add Multi-Test Visit",
  },
] as const;

export default function ChaosPanelPage() {
  const { staff } = useStaff();
  const [simState, setSimState] = useState<SimState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const [urgentReason, setUrgentReason] = useState("Chaos scenario urgent escalation review");

  const canUrgent = Boolean(
    staff && (staff.role === "DOCTOR" || staff.role === "MANAGER") && staff.canAssignUrgency,
  );

  const loadState = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch("/api/simulation/state", { cache: "no-store" });
      if (res.status === 404) {
        throw new Error("Chaos Panel is disabled (DEMO_MODE=false).");
      }
      if (!res.ok) throw new Error(await readApiError(res, "Unable to read simulation state."));
      setSimState((await res.json()) as SimState);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Simulation unavailable.");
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
      if (!res.ok) throw new Error(await readApiError(res, "Failed to advance clock."));
      const data = (await res.json()) as {
        operationalNow: string;
        transitionsApplied: number;
      };
      setToast({
        kind: "success",
        message: `Clock advanced +${minutes} min (${data.transitionsApplied} lazy reconciliation transition(s)). Tokens/sessions unaffected.`,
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
      if (!res.ok) throw new Error(await readApiError(res, "Scenario failed."));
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
      if (!res.ok) throw new Error(await readApiError(res, "Reset failed."));
      setToast({
        kind: "success",
        message: `Reset demo-tagged records to clean ${snapshot} baseline.`,
      });
      await loadState();
    } catch (err) {
      setToast({ kind: "error", message: err instanceof Error ? err.message : "Reset error." });
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <LoadingState label="Loading Chaos Panel & simulated clock..." />;
  if (error || !simState) return <ErrorBanner message={error ?? "Simulation disabled."} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Chaos Panel
            </h1>
            <Badge tone="amber">DEMO_MODE ONLY · Isolated Run</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Repeatable disruption triggers mutating demo-tagged records only. Every action writes an audit event.
          </p>
        </div>
        <Link href="/queue">
          <Button variant="outline" size="sm">
            Inspect Live Queue
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </Link>
      </div>

      {toast ? (
        <FeedbackToast kind={toast.kind} message={toast.message} onDismiss={() => setToast(null)} />
      ) : null}

      {/* Simulated Clock Card */}
      <Card className="border-amber-200 bg-gradient-to-r from-amber-50/70 to-white">
        <CardHeader>
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500 text-white">
              <Clock className="h-4 w-4" />
            </div>
            <div>
              <CardTitle>Database-Backed Simulated Operational Clock</CardTitle>
              <p className="text-xs text-slate-600">
                Snapshot: <strong>{simState.snapshotName ?? "custom"}</strong> · Run ID:{" "}
                <code className="text-[11px]">{simState.activeRunId}</code>
              </p>
            </div>
          </div>
          <Badge tone="amber">SIMULATED</Badge>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="tabular-nums text-2xl font-semibold text-slate-900">
              {formatIstDateTime(simState.operationalNow)} IST
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              Advances operational time only; real wall-clock audit timestamps, sessions, and public tokens never expire.
            </p>
          </div>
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
            <Button
              variant="outline"
              size="sm"
              disabled={busy !== null}
              onClick={() => void handleReset("day-start")}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset Day-Start (08:00)
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={busy !== null}
              onClick={() => void handleReset("midday")}
            >
              Load Midday (11:00)
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Urgent Insert Card (Permission Gated!) */}
      <Card className="border-rose-200/80">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-rose-600" />
            <CardTitle>Mark Eligible Patient Urgent (Tier 0)</CardTitle>
          </div>
          <Badge tone={canUrgent ? "rose" : "neutral"}>
            {canUrgent ? "canAssignUrgency = true" : "Permission required"}
          </Badge>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={urgentReason}
            onChange={(e) => setUrgentReason(e.target.value)}
            aria-label="Mandatory urgency reason"
            placeholder="Mandatory clinical urgency reason"
            className="h-9 min-w-[260px] flex-1 rounded-lg border border-slate-200 px-3 text-sm"
          />
          <Button
            variant="danger"
            disabled={!canUrgent || urgentReason.trim().length < 5 || busy !== null}
            title={
              canUrgent
                ? "Marks one eligible task urgent"
                : "Requires DOCTOR or MANAGER with canAssignUrgency=true"
            }
            onClick={() => void handleScenario("URGENT_INSERT", true)}
          >
            Trigger Urgent Case
          </Button>
        </CardContent>
      </Card>

      {/* Scenario Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {SCENARIO_CARDS.map((sc) => {
          const Icon = sc.icon;
          return (
            <Card key={sc.id}>
              <CardContent className="flex h-full flex-col justify-between gap-4 p-5">
                <div>
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h2 className="mt-3 text-sm font-semibold text-slate-900">{sc.title}</h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{sc.desc}</p>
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
