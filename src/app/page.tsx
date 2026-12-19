import Link from "next/link";
import {
  Activity,
  ArrowRight,
  Clock,
  HeartHandshake,
  ListChecks,
  ShieldCheck,
} from "lucide-react";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      <header className="border-b border-slate-200/70 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[15px] font-semibold tracking-tight text-slate-900">
                FlowDesk
              </p>
              <p className="text-xs text-slate-500">Smart Queue for Clinics</p>
            </div>
          </div>
          <Link
            href="/login"
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700"
          >
            Sign in
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-16 lg:py-24">
        <div className="grid items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <span className="inline-flex items-center rounded-full border border-blue-200/80 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
              Interactive demo · Sample clinic data
            </span>
            <h1 className="mt-5 text-4xl font-semibold tracking-tight text-slate-900 sm:text-[44px] sm:leading-[1.15]">
              Calm, fair patient flow for busy diagnostic centres.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600">
              Instead of juggling paper tokens and spreadsheets, FlowDesk shows staff
              who should be called next, explains why in plain English, keeps multi-test
              visits in the right order, and gives patients honest wait-time ranges.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-medium text-white shadow-xs transition-colors hover:bg-blue-700"
              >
                Open Staff Desk
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/overview"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                View Today&apos;s Overview
              </Link>
            </div>
            <p className="mt-5 text-[13px] text-slate-500">
              All patient names and phone numbers in this demo are fictional. FlowDesk assists
              front-desk coordination and never makes medical decisions.
            </p>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-slate-200/80 bg-white p-7 shadow-xs">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                How FlowDesk helps
              </p>
              <div className="mt-5 space-y-5">
                {[
                  {
                    icon: ListChecks,
                    title: "Clear next-patient suggestions",
                    desc: "Always explains why one patient is ahead of another in simple words.",
                  },
                  {
                    icon: Clock,
                    title: "Honest wait-time ranges",
                    desc: "Shows realistic windows like “20–35 min” that update automatically when delays happen.",
                  },
                  {
                    icon: HeartHandshake,
                    title: "Fairness built in",
                    desc: "Balances appointments, walk-ins, long waits, and urgent cases approved by doctors.",
                  },
                  {
                    icon: ShieldCheck,
                    title: "Staff stay in charge",
                    desc: "Nothing calls or moves a patient silently. Private patient links hide personal details.",
                  },
                ].map((feature) => {
                  const Icon = feature.icon;
                  return (
                    <div key={feature.title} className="flex gap-3.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                        <Icon className="h-[18px] w-[18px]" />
                      </div>
                      <div>
                        <h2 className="text-[14px] font-semibold text-slate-900">
                          {feature.title}
                        </h2>
                        <p className="mt-0.5 text-[13px] leading-relaxed text-slate-600">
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
