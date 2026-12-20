"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { ClerkSignOutBinder } from "./ClerkAuthBridge";

export interface CurrentStaffInfo {
  id: string;
  displayName: string;
  role: "RECEPTIONIST" | "DOCTOR" | "MANAGER";
  canAssignUrgency: boolean;
  demoReviewer: boolean;
  doctorResourceId: string | null;
  accessExpiresAt: string | null;
}

export interface DemoSwitcherInfo {
  enabled: boolean;
  baseDisplayName: string;
  activeClerkUserId: string;
}

export interface StaffContextValue {
  staff: CurrentStaffInfo | null;
  demoMode: boolean;
  devAuthStub: boolean;
  demoSwitcher: DemoSwitcherInfo | null;
  loading: boolean;
  error: string | null;
  accessDenied: string | null;
  refreshStaff: () => Promise<void>;
  switchDemoPersona: (clerkUserId: string | null) => Promise<void>;
  signOut: () => Promise<void>;
}

const StaffContext = createContext<StaffContextValue>({
  staff: null,
  demoMode: false,
  devAuthStub: false,
  demoSwitcher: null,
  loading: true,
  error: null,
  accessDenied: null,
  refreshStaff: async () => {},
  switchDemoPersona: async () => {},
  signOut: async () => {},
});

export function StaffProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [staff, setStaff] = useState<CurrentStaffInfo | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [devAuthStub, setDevAuthStub] = useState(false);
  const [demoSwitcher, setDemoSwitcher] = useState<DemoSwitcherInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState<string | null>(null);
  const [clerkMounted, setClerkMounted] = useState(false);
  const clerkSignOutRef = useRef<(() => Promise<void>) | null>(null);

  const handleBindClerkSignOut = useCallback(
    (fn: (() => Promise<void>) | null) => {
      clerkSignOutRef.current = fn;
    },
    [],
  );

  const refreshStaff = useCallback(async () => {
    try {
      setError(null);
      setAccessDenied(null);
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.status === 401) {
        setStaff(null);
        setLoading(false);
        router.replace("/login");
        return;
      }
      if (res.status === 403) {
        const body = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setStaff(null);
        // Clerk session is valid here, so mount Clerk sign-out bridge cleanly.
        setClerkMounted(true);
        setAccessDenied(
          body?.error?.message ??
            "Your account does not have access to this FlowDesk clinic yet.",
        );
        setLoading(false);
        return;
      }
      if (!res.ok) {
        throw new Error("Could not verify your sign-in session.");
      }
      const data = (await res.json()) as {
        staff: CurrentStaffInfo;
        flags: { demoMode: boolean; devAuthStub: boolean };
        demoSwitcher?: DemoSwitcherInfo;
      };
      setStaff(data.staff);
      setDemoMode(data.flags.demoMode);
      setDevAuthStub(data.flags.devAuthStub);
      setDemoSwitcher(data.demoSwitcher?.enabled ? data.demoSwitcher : null);
      setClerkMounted(!data.flags.devAuthStub);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication error.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  const switchDemoPersona = useCallback(async (clerkUserId: string | null) => {
    const res = await fetch("/api/auth/demo-switch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clerkUserId }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      throw new Error(body?.error?.message ?? "Could not switch demo role.");
    }
    const data = (await res.json()) as {
      activeRole?: "RECEPTIONIST" | "DOCTOR" | "MANAGER";
    };
    const path = window.location.pathname;
    const managerOnly = ["/insights", "/chaos", "/activity"].some((p) =>
      path.startsWith(p),
    );
    const receptionOrManagerOnly = ["/patients", "/appointments"].some((p) =>
      path.startsWith(p),
    );
    const shouldRedirectToQueue =
      (managerOnly && data.activeRole !== "MANAGER") ||
      (receptionOrManagerOnly && data.activeRole === "DOCTOR");
    window.location.assign(shouldRedirectToQueue ? "/queue" : path);
  }, []);

  const signOut = useCallback(async () => {
    if (demoSwitcher?.enabled) {
      await fetch("/api/auth/demo-switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clerkUserId: null }),
      }).catch(() => {});
    }
    if (clerkSignOutRef.current) {
      await clerkSignOutRef.current();
      setStaff(null);
      return;
    }
    await fetch("/api/auth/dev-logout", { method: "POST" });
    setStaff(null);
    router.replace("/login");
  }, [demoSwitcher, router]);

  useEffect(() => {
    void refreshStaff();
  }, [refreshStaff]);

  return (
    <StaffContext.Provider
      value={{
        staff,
        demoMode,
        devAuthStub,
        demoSwitcher,
        loading,
        error,
        accessDenied,
        refreshStaff,
        switchDemoPersona,
        signOut,
      }}
    >
      {clerkMounted ? <ClerkSignOutBinder onBind={handleBindClerkSignOut} /> : null}
      {children}
    </StaffContext.Provider>
  );
}

export function useStaff() {
  return useContext(StaffContext);
}
