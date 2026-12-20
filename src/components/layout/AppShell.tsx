"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  CalendarClock,
  Clock,
  FlaskConical,
  History,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Menu,
  Stethoscope,
  Users,
  X,
} from "lucide-react";
import { useStaff } from "@/components/auth/StaffContext";
import { Badge } from "@/components/ui/badge";
import { ErrorBanner, LoadingState } from "@/components/ui/states";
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
    label: "Patients",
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
    label: "Doctors & Rooms",
    icon: Stethoscope,
    roles: ["RECEPTIONIST", "DOCTOR", "MANAGER"],
    allowDemoReviewer: true,
  },
  {
    href: "/insights",
    label: "Insights",
    icon: BarChart3,
    roles: ["MANAGER"],
    allowDemoReviewer: true,
  },
  {
    href: "/chaos",
    label: "Test Scenarios",
    icon: FlaskConical,
    roles: ["MANAGER"],
    demoOnly: true,
    allowDemoReviewer: true,
  },
  {
    href: "/activity",
    label: "Activity",
    icon: History,
    roles: ["MANAGER"],
    allowDemoReviewer: true,
  },
];

function friendlyRole(role: "RECEPTIONIST" | "DOCTOR" | "MANAGER"): string {
  if (role === "MANAGER") return "Manager";
  if (role === "DOCTOR") return "Doctor";
  return "Reception";
}

interface DemoPersonaOption {
  clerkUserId: string;
  displayName: string;
  role: "RECEPTIONIST" | "DOCTOR" | "MANAGER";
  canAssignUrgency: boolean;
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const {
    staff,
    demoMode,
    demoSwitcher,
    loading,
    error,
    accessDenied,
    refreshStaff,
    switchDemoPersona,
    signOut,
  } = useStaff();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [demoBase, setDemoBase] = useState<DemoPersonaOption | null>(null);
  const [demoPersonas, setDemoPersonas] = useState<DemoPersonaOption[]>([]);
  const [switchingRole, setSwitchingRole] = useState(false);

  useEffect(() => {
    if (!demoSwitcher?.enabled) {
      setDemoPersonas([]);
      setDemoBase(null);
      return;
    }
    let active = true;
    fetch("/api/auth/demo-personas", { cache: "no-store" })
      .then(async (res) => {
        if (!active || !res.ok) return;
        const data = (await res.json()) as {
          base: DemoPersonaOption;
          personas: DemoPersonaOption[];
        };
        if (active) {
          setDemoBase(data.base);
          setDemoPersonas(data.personas);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [demoSwitcher?.enabled]);

  const handleDemoSwitch = async (value: string) => {
    setSwitchingRole(true);
    try {
      const target =
        demoBase && value === demoBase.clerkUserId ? null : value;
      await switchDemoPersona(target);
    } catch {
      setSwitchingRole(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f8fafc]">
        <LoadingState label="Opening your workspace..." />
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

  if (accessDenied) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f8fafc] p-6">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
          <h1 className="text-lg font-semibold text-slate-900">
            Access not enabled yet
          </h1>
          <p className="mt-2 text-[13.5px] leading-relaxed text-slate-600">
            {accessDenied}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Please ask the clinic admin for a FlowDesk invitation with a staff or demo reviewer role.
          </p>
          <button
            type="button"
            onClick={() => void signOut()}
            className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </div>
    );
  }

  if (!staff) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f8fafc]">
        <LoadingState label="Taking you to sign in..." />
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => {
    if (item.demoOnly && !demoMode) return false;
    if (item.roles.includes(staff.role)) return true;
    if (demoMode && staff.demoReviewer && item.allowDemoReviewer) return true;
    return false;
  });

  const renderDemoRoleSwitcher = () => {
    if (!demoSwitcher?.enabled || !demoBase || demoPersonas.length === 0) {
      return null;
    }
    return (
      <div className="mb-2.5">
        <label
          htmlFor="flowdesk-demo-role-switcher"
          className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-500"
        >
          Preview role
        </label>
        <select
          id="flowdesk-demo-role-switcher"
          name="demoRole"
          disabled={switchingRole}
          value={demoSwitcher.activeClerkUserId}
          onChange={(e) => void handleDemoSwitch(e.target.value)}
          className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12.5px] font-medium text-slate-700 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:opacity-60"
        >
          <option value={demoBase.clerkUserId}>
            {demoBase.displayName.split(" (")[0]} — {friendlyRole(demoBase.role)} (Default)
          </option>
          {demoPersonas.map((p) => (
            <option key={p.clerkUserId} value={p.clerkUserId}>
              {p.displayName.split(" (")[0]} — {friendlyRole(p.role)}
              {p.canAssignUrgency ? " (Urgency)" : ""}
            </option>
          ))}
        </select>
      </div>
    );
  };

  const renderNavLinks = (closeOnClick = false) => (
    <nav aria-label="Primary" className="mt-5 flex-1 space-y-1 px-3">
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
              "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[14px] font-medium transition-colors",
              active
                ? "bg-blue-50 text-blue-700"
                : "text-slate-600 hover:bg-slate-100/80 hover:text-slate-900",
            )}
          >
            <Icon
              className={cn(
                "h-[18px] w-[18px] shrink-0",
                active ? "text-blue-600" : "text-slate-400",
              )}
            />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-[#f8fafc]">
      {/* Airy Minimal Light Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-slate-200/80 lg:bg-white">
        <div className="flex h-16 items-center gap-2.5 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
            <Activity className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[15px] font-semibold tracking-tight text-slate-900">
              FlowDesk
            </p>
            <p className="text-xs text-slate-500">Patient Flow Desk</p>
          </div>
        </div>
        {renderNavLinks()}
        <div className="border-t border-slate-100 p-4">
          {renderDemoRoleSwitcher()}
          <div className="rounded-xl bg-slate-50 p-3.5">
            <p className="truncate text-[13px] font-semibold text-slate-900">
              {staff.displayName.split(" (")[0]}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <Badge tone="neutral">{friendlyRole(staff.role)}</Badge>
              {staff.canAssignUrgency ? (
                <Badge tone="teal">Can mark urgent</Badge>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
          >
            <LogOut className="h-4 w-4 text-slate-400" />
            Switch user / Sign out
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative flex w-72 flex-col border-r border-slate-200 bg-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-100 px-5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
                  <Activity className="h-4 w-4" />
                </div>
                <span className="text-[15px] font-semibold text-slate-900">
                  FlowDesk
                </span>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setDrawerOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNavLinks(true)}
            <div className="border-t border-slate-100 p-4">
              {demoSwitcher?.enabled && demoBase && demoPersonas.length > 0 ? (
                <div className="mb-2.5">
                  <label
                    htmlFor="flowdesk-demo-role-switcher-mobile"
                    className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-slate-500"
                  >
                    Preview role
                  </label>
                  <select
                    id="flowdesk-demo-role-switcher-mobile"
                    name="demoRoleMobile"
                    disabled={switchingRole}
                    value={demoSwitcher.activeClerkUserId}
                    onChange={(e) => void handleDemoSwitch(e.target.value)}
                    className="h-9 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-[12.5px] font-medium text-slate-700"
                  >
                    <option value={demoBase.clerkUserId}>
                      {demoBase.displayName.split(" (")[0]} — {friendlyRole(demoBase.role)} (Default)
                    </option>
                    {demoPersonas.map((p) => (
                      <option key={p.clerkUserId} value={p.clerkUserId}>
                        {p.displayName.split(" (")[0]} — {friendlyRole(p.role)}
                        {p.canAssignUrgency ? " (Urgency)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
              <button
                type="button"
                onClick={() => void signOut()}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-[13px] font-medium text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="h-4 w-4" />
                Sign out
              </button>
            </div>
          </aside>
        </div>
      ) : null}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200/70 bg-white/90 px-4 backdrop-blur-sm sm:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setDrawerOpen(true)}
              className="shrink-0 rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="hidden truncate text-[13px] text-slate-500 sm:inline">
              Sunrise Diagnostic Centre (Demo)
            </span>
            {demoMode ? (
              <Badge tone="amber">
                <Clock className="h-3 w-3" />
                Sample data
              </Badge>
            ) : null}
          </div>
          <div className="flex items-center gap-2.5">
            <span className="hidden text-[13px] font-medium text-slate-700 sm:inline">
              {staff.displayName.split(" (")[0]}
            </span>
            <Badge tone={staff.role === "MANAGER" ? "indigo" : staff.role === "DOCTOR" ? "teal" : "blue"}>
              {friendlyRole(staff.role)}
            </Badge>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
