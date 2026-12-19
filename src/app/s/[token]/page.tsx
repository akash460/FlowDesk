"use client";

import { use, useCallback, useEffect, useState } from "react";
import { Activity, Clock, MapPin, RefreshCw, ShieldCheck } from "lucide-react";
import { formatIstTime } from "@/lib/format";

interface PublicStatusPayload {
  publicRef: string;
  stage: "WAITING" | "CALLED" | "IN_PROGRESS" | "COMPLETED" | "BLOCKED";
  etaDisplay: string;
  etaLowerMinutes: number | null;
  etaUpperMinutes: number | null;
  etaUnavailableReason: string | null;
  limitedHistory: boolean;
  nextStepInstruction: string;
  updatedAt: string;
}

const STAGE_STYLES: Record<PublicStatusPayload["stage"], { label: string; cls: string }> = {
  WAITING: { label: "Waiting", cls: "bg-teal-50 text-teal-800 border-teal-200" },
  CALLED: { label: "Your turn now", cls: "bg-amber-50 text-amber-800 border-amber-300" },
  IN_PROGRESS: { label: "In progress", cls: "bg-blue-50 text-blue-800 border-blue-200" },
  COMPLETED: { label: "All done", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  BLOCKED: { label: "Waiting on earlier test", cls: "bg-slate-100 text-slate-700 border-slate-200" },
};

export default function PatientPublicStatusPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const [data, setData] = useState<PublicStatusPayload | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/public/status?token=${encodeURIComponent(token)}`,
        { cache: "no-store" },
      );
      if (!res.ok) {
        setNotFound(true);
        setData(null);
        return;
      }
      setNotFound(false);
      setData((await res.json()) as PublicStatusPayload);
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f8fafc] px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="flex items-center justify-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Activity className="h-4 w-4" />
          </div>
          <span className="text-[15px] font-semibold text-slate-900">
            Your Visit Status
          </span>
        </div>

        <div className="rounded-3xl border border-slate-200/80 bg-white p-7 shadow-xs">
          {loading ? (
            <p className="py-10 text-center text-sm text-slate-500">
              Checking your latest status...
            </p>
          ) : notFound || !data ? (
            <div className="py-8 text-center">
              <p className="text-base font-semibold text-slate-900">
                Link not active
              </p>
              <p className="mt-2 text-[13.5px] leading-relaxed text-slate-600">
                This visit link may have expired or been replaced. Please ask the front desk for a new link.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    Reference number
                  </p>
                  <p className="font-mono text-2xl font-bold tracking-tight text-slate-900">
                    {data.publicRef}
                  </p>
                </div>
                <span
                  className={`rounded-full border px-3 py-1 text-xs font-semibold ${STAGE_STYLES[data.stage].cls}`}
                >
                  {STAGE_STYLES[data.stage].label}
                </span>
              </div>

              <div className="rounded-2xl bg-slate-50 p-4">
                <div className="flex items-center gap-2 text-[13px] font-medium text-slate-600">
                  <Clock className="h-4 w-4 text-blue-600" />
                  <span>Estimated wait</span>
                </div>
                <p className="mt-1.5 text-[22px] font-semibold text-slate-900">
                  {data.etaDisplay}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  This is a best estimate and may change if an earlier test runs long.
                  {data.limitedHistory ? " Based on today's early data." : ""}
                </p>
              </div>

              <div className="rounded-2xl border border-teal-200/80 bg-teal-50/60 p-4">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-teal-800">
                  <MapPin className="h-4 w-4 text-teal-600" />
                  <span>What to do next</span>
                </div>
                <p className="mt-1.5 text-[14.5px] font-medium leading-snug text-teal-950">
                  {data.nextStepInstruction}
                </p>
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-500">
                <span>Updated {formatIstTime(data.updatedAt)}</span>
                <button
                  type="button"
                  onClick={() => void load()}
                  className="inline-flex items-center gap-1.5 font-medium text-blue-600 hover:underline cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Refresh
                </button>
              </div>
            </div>
          )}
        </div>

        <p className="flex items-center justify-center gap-1.5 px-2 text-center text-xs leading-snug text-slate-500">
          <ShieldCheck className="h-4 w-4 shrink-0 text-slate-400" />
          <span>Private view — your name, phone, and medical details are never shown here.</span>
        </p>
      </div>
    </div>
  );
}
