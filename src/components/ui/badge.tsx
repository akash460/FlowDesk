import type { HTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap",
  {
    variants: {
      tone: {
        neutral: "border-slate-200 bg-slate-50 text-slate-700",
        blue: "border-blue-200 bg-blue-50 text-blue-700",
        teal: "border-teal-200 bg-teal-50 text-teal-700",
        emerald: "border-emerald-200 bg-emerald-50 text-emerald-700",
        amber: "border-amber-200 bg-amber-50 text-amber-800",
        rose: "border-rose-200 bg-rose-50 text-rose-700",
        indigo: "border-indigo-200 bg-indigo-50 text-indigo-700",
        dark: "border-slate-800 bg-slate-900 text-white",
      },
    },
    defaultVariants: {
      tone: "neutral",
    },
  },
);

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />;
}

export function StepStatusBadge({ status }: { status: string }) {
  switch (status) {
    case "READY":
    case "WAITING":
      return <Badge tone="teal">{status === "READY" ? "Ready" : "Waiting"}</Badge>;
    case "CALLED":
      return <Badge tone="amber">Called</Badge>;
    case "IN_PROGRESS":
      return <Badge tone="blue">In progress</Badge>;
    case "COMPLETED":
      return <Badge tone="emerald">Completed</Badge>;
    case "BLOCKED":
      return <Badge tone="neutral">Blocked</Badge>;
    case "NO_SHOW":
      return <Badge tone="rose">No-show</Badge>;
    case "CANCELLED":
    case "SKIPPED":
      return <Badge tone="neutral">{status}</Badge>;
    default:
      return <Badge tone="neutral">{status}</Badge>;
  }
}

export function ResourceStatusBadge({ status }: { status: string }) {
  switch (status) {
    case "AVAILABLE":
      return <Badge tone="emerald">Available</Badge>;
    case "BUSY":
      return <Badge tone="blue">Busy</Badge>;
    case "DELAYED":
      return <Badge tone="amber">Delayed</Badge>;
    case "DOWN":
      return <Badge tone="rose">Offline</Badge>;
    case "OFF_SHIFT":
      return <Badge tone="neutral">Off shift</Badge>;
    default:
      return <Badge tone="neutral">{status}</Badge>;
  }
}

export function TierBadge({ tier }: { tier: 0 | 1 | 2 | null }) {
  if (tier === 0) return <Badge tone="rose">Tier 0 · Urgent</Badge>;
  if (tier === 1) return <Badge tone="amber">Tier 1 · Prolonged</Badge>;
  if (tier === 2) return <Badge tone="indigo">Tier 2 · Standard</Badge>;
  return <Badge tone="neutral">—</Badge>;
}
