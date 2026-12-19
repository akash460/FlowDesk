"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";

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
  refreshStaff: () => Promise<void>;
  signOut: () => Promise<void>;
}

const StaffContext = createContext<StaffContextValue>({
  staff: null,
  demoMode: false,
  devAuthStub: false,
  loading: true,
  error: null,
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

  const refreshStaff = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        setStaff(null);
        setLoading(false);
        router.replace("/login");
        return;
      }
      if (!res.ok) {
        throw new Error("Unable to verify staff session.");
      }
      const data = (await res.json()) as {
        staff: CurrentStaffInfo;
        flags: { demoMode: boolean; devAuthStub: boolean };
      };
      setStaff(data.staff);
      setDemoMode(data.flags.demoMode);
      setDevAuthStub(data.flags.devAuthStub);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication error.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  const signOut = useCallback(async () => {
    await fetch("/api/auth/dev-logout", { method: "POST" });
    setStaff(null);
    router.replace("/login");
  }, [router]);

  useEffect(() => {
    void refreshStaff();
  }, [refreshStaff]);

  return (
    <StaffContext.Provider
      value={{ staff, demoMode, devAuthStub, loading, error, refreshStaff, signOut }}
    >
      {children}
    </StaffContext.Provider>
  );
}

export function useStaff() {
  return useContext(StaffContext);
}
