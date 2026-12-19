import type { HTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
  {
    variants: {
      tone: {
        neutral: "border-slate-200 bg-slate-50 text-slate-700",
        blue: "border-blue-200/80 bg-blue-50 text-blue-700",
        teal: "border-teal-200/80 bg-teal-50 text-teal-700",
        emerald: "border-emerald-200/80 bg-emerald-50 text-emerald-700",
        amber: "border-amber-200/80 bg-amber-50 text-amber-800",
        rose: "border-rose-200/80 bg-rose-50 text-rose-700",
        indigo: "border-indigo-200/80 bg-indigo-50 text-indigo-700",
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
      return <Badge tone="emerald">Done</Badge>;
    case "BLOCKED":
      return <Badge tone="neutral">Waiting on tests</Badge>;
    case "NO_SHOW":
      return <Badge tone="rose">Missed call</Badge>;
    case "CANCELLED":
    case "SKIPPED":
      return <Badge tone="neutral">{status === "CANCELLED" ? "Cancelled" : "Skipped"}</Badge>;
    default:
      return <Badge tone="neutral">{status}</Badge>;
  }
}

export function ResourceStatusBadge({ status }: { status: string }) {
  switch (status) {
    case "AVAILABLE":
      return <Badge tone="emerald">Free</Badge>;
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
  if (tier === 0) return <Badge tone="rose">Urgent</Badge>;
  if (tier === 1) return <Badge tone="amber">Long wait</Badge>;
  if (tier === 2) return <Badge tone="indigo">Standard</Badge>;
  return null;
}
