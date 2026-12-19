"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  CalendarClock,
  Clock,
  Flame,
  History,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Menu,
  ShieldCheck,
  Stethoscope,
  Users,
  X,
} from "lucide-react";
import { useStaff } from "@/components/auth/StaffContext";
import { Badge } from "@/components/ui/badge";
import { LoadingState, ErrorBanner } from "@/components/ui/states";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  roles: Array<"RECEPTIONIST" | "DOCTOR" | "MANAGER">;
  demoOnly?: boolean;
  allowDemoReviewer?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/overview",
    label: "Overview",
    icon: LayoutDashboard,
    roles: ["RECEPTIONIST", "DOCTOR", "MANAGER"],
    allowDemoReviewer: true,
  },
  {
    href: "/queue",
    label: "Live Queue",
    icon: ListOrdered,
    roles: ["RECEPTIONIST", "DOCTOR", "MANAGER"],
    allowDemoReviewer: true,
  },
  {
    href: "/patients",
    label: "Patients & Visits",
    icon: Users,
    roles: ["RECEPTIONIST", "MANAGER"],
    allowDemoReviewer: true,
  },
  {
    href: "/appointments",
    label: "Appointments",
    icon: CalendarClock,
    roles: ["RECEPTIONIST", "MANAGER"],
    allowDemoReviewer: true,
  },
  {
    href: "/resources",
    label: "Doctors & Stations",
    icon: Stethoscope,
    roles: ["RECEPTIONIST", "DOCTOR", "MANAGER"],
    allowDemoReviewer: true,
  },
  {
    href: "/insights",
    label: "Manager Insights",
    icon: BarChart3,
    roles: ["MANAGER"],
    allowDemoReviewer: true,
  },
  {
    href: "/chaos",
    label: "Chaos Panel",
    icon: Flame,
    roles: ["MANAGER"],
    demoOnly: true,
    allowDemoReviewer: true,
  },
  {
    href: "/activity",
    label: "Activity Log",
    icon: History,
    roles: ["MANAGER"],
    allowDemoReviewer: true,
  },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { staff, demoMode, loading, error, refreshStaff, signOut } = useStaff();
  const [drawerOpen, setDrawerOpen] = useState(false);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f8fb]">
        <LoadingState label="Verifying staff access..." />
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-lg p-8">
        <ErrorBanner message={error} onRetry={() => void refreshStaff()} />
      </div>
    );
  }

  if (!staff) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f8fb]">
        <LoadingState label="Redirecting to sign in..." />
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (item.demoOnly && !demoMode) return false;
    if (item.roles.includes(staff.role)) return true;
    if (demoMode && staff.demoReviewer && item.allowDemoReviewer) return true;
    return false;
  });

  const renderNavLinks = (closeOnClick = false) => (
    <nav aria-label="Primary" className="mt-6 flex-1 space-y-1 px-3">
      {visibleNav.map((item) => {
        const Icon = item.icon;
        const active =
          pathname === item.href ||
          (item.href !== "/overview" && pathname.startsWith(`${item.href}/`));
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => closeOnClick && setDrawerOpen(false)}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
              active
                ? "bg-blue-600 text-white shadow-xs"
                : "text-slate-300 hover:bg-slate-800/80 hover:text-white",
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[#f6f8fb]">
      {/* Desktop Deep Navy Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-64 lg:flex-col lg:bg-[#0f172a] lg:text-white">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-800 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white">
            <Activity className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold tracking-tight text-white">FlowDesk</p>
            <p className="text-[11px] text-slate-400">The Intelligent Queue</p>
          </div>
        </div>
        {renderNavLinks()}
        <div className="border-t border-slate-800 p-4">
          <div className="rounded-xl bg-slate-800/70 p-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0 text-teal-400" />
              <p className="truncate text-xs font-medium text-white">
                {staff.displayName}
              </p>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <span className="rounded-full bg-slate-700 px-2 py-0.5 text-[10px] font-medium text-slate-200">
                {staff.role}
              </span>
              {staff.canAssignUrgency ? (
                <span className="rounded-full bg-teal-500/20 px-2 py-0.5 text-[10px] font-medium text-teal-300">
                  Urgency permitted
                </span>
              ) : null}
              {staff.demoReviewer ? (
                <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                  Demo reviewer
                </span>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative flex w-72 flex-col bg-[#0f172a] text-white shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
                  <Activity className="h-4 w-4" />
                </div>
                <span className="text-sm font-semibold">FlowDesk</span>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setDrawerOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderNavLinks(true)}
            <div className="border-t border-slate-800 p-4">
              <button
                type="button"
                onClick={() => void signOut()}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          </aside>
        </div>
      ) : null}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-2 border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur-xs sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setDrawerOpen(true)}
              className="shrink-0 rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex min-w-0 items-center gap-2">
              <span className="hidden truncate text-xs font-medium text-slate-500 sm:inline">
                Diagnostic Centre Ops
              </span>
              {demoMode ? (
                <Badge tone="amber">
                  <Clock className="h-3 w-3" />
                  DEMO · Fictional
                </Badge>
              ) : null}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-slate-500 sm:inline">
              {staff.displayName}
            </span>
            <Badge tone={staff.role === "MANAGER" ? "indigo" : staff.role === "DOCTOR" ? "teal" : "blue"}>
              {staff.role}
            </Badge>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
