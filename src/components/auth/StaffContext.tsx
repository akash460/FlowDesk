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

export interface StaffContextValue {
  staff: CurrentStaffInfo | null;
  demoMode: boolean;
  devAuthStub: boolean;
  loading: boolean;
  error: string | null;
  accessDenied: string | null;
  refreshStaff: () => Promise<void>;
  signOut: () => Promise<void>;
}

const StaffContext = createContext<StaffContextValue>({
  staff: null,
  demoMode: false,
  devAuthStub: false,
  loading: true,
  error: null,
  accessDenied: null,
  refreshStaff: async () => {},
  signOut: async () => {},
});

export function StaffProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [staff, setStaff] = useState<CurrentStaffInfo | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [devAuthStub, setDevAuthStub] = useState(false);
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
      };
      setStaff(data.staff);
      setDemoMode(data.flags.demoMode);
      setDevAuthStub(data.flags.devAuthStub);
      setClerkMounted(!data.flags.devAuthStub);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication error.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  const signOut = useCallback(async () => {
    if (clerkSignOutRef.current) {
      await clerkSignOutRef.current();
      setStaff(null);
      return;
    }
    await fetch("/api/auth/dev-logout", { method: "POST" });
    setStaff(null);
    router.replace("/login");
  }, [router]);

  useEffect(() => {
    void refreshStaff();
  }, [refreshStaff]);

  return (
    <StaffContext.Provider
      value={{
        staff,
        demoMode,
        devAuthStub,
        loading,
        error,
        accessDenied,
        refreshStaff,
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
