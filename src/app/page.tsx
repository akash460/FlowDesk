import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Clock,
  GitBranch,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#f6f8fb] text-slate-900">
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#0f172a] text-white">
              <Activity className="h-5 w-5 text-blue-400" />
            </div>
            <div>
              <p className="text-sm font-semibold tracking-tight text-slate-900">
                FlowDesk
              </p>
              <p className="text-[11px] text-slate-500">The Intelligent Queue</p>
            </div>
          </div>
          <Link
            href="/login"
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700"
          >
            Staff Sign In
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-16 lg:py-24">
        <div className="grid items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-medium text-teal-700">
              Explainable Patient-Flow Orchestrator · Fictional Demo
            </span>
            <h1 className="mt-5 text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl">
              Not a token queue. Coordinated flow for busy diagnostic centres.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
              FlowDesk connects patients, multi-step test dependencies, compatible doctors,
              and diagnostic stations. Every recommendation comes with clear eligibility checks,
              fairness tiers, and honest ETA ranges — while authorised staff keep final control.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-xl bg-[#0f172a] px-5 py-3 text-sm font-medium text-white shadow-sm transition-colors hover:bg-slate-800"
              >
                Open Operations Console
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/overview"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                Go to Dashboard
              </Link>
            </div>
            <p className="mt-4 text-xs text-slate-500">
              Built for the Full-Stack Engineering Assessment. All sample records are fictional;
              no clinical diagnosis or automated triage is performed.
            </p>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Core Capabilities
              </p>
              <div className="mt-5 space-y-5">
                {[
                  {
                    icon: Sparkles,
                    title: "Why This Patient Next?",
                    desc: "Transparent Tier 0 / Tier 1 / Tier 2 ranking in minute units with persisted DecisionSnapshot audits.",
                  },
                  {
                    icon: GitBranch,
                    title: "Multi-Test Dependencies & Exclusivity",
                    desc: "Prevents calling one patient into two rooms at once and blocks consultations until prerequisites finish.",
                  },
                  {
                    icon: Clock,
                    title: "Honest ETA Ranges & Disruptions",
                    desc: "Recomputes ranges dynamically across doctor delays, station outages, overruns, and rolling durations.",
                  },
                  {
                    icon: ShieldCheck,
                    title: "Human Control & Hardened Status Links",
                    desc: "Explicit urgency permission, optimistic concurrency (409 on conflict), and zero-PII tokenised patient status pages.",
                  },
                ].map((feature) => {
                  const Icon = feature.icon;
                  return (
                    <div key={feature.title} className="flex gap-3.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <h2 className="text-sm font-semibold text-slate-900">
                          {feature.title}
                        </h2>
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                          {feature.desc}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
