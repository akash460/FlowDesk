"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Activity, AlertCircle, Shield, UserCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadingState } from "@/components/ui/states";

interface DevAccount {
  id: string;
  clerkUserId: string;
  displayName: string;
  role: "RECEPTIONIST" | "DOCTOR" | "MANAGER";
  canAssignUrgency: boolean;
  demoReviewer: boolean;
}

function roleLabel(role: DevAccount["role"]): string {
  if (role === "MANAGER") return "Manager";
  if (role === "DOCTOR") return "Doctor";
  return "Reception";
}

function roleSummary(acc: DevAccount): string {
  if (acc.demoReviewer) return "Can review all demo screens and test scenarios";
  if (acc.role === "MANAGER" && acc.canAssignUrgency) {
    return "Full clinic view + can mark urgent cases & test scenarios";
  }
  if (acc.role === "MANAGER") {
    return "Full clinic view & rerouting (cannot mark urgent cases)";
  }
  if (acc.role === "DOCTOR" && acc.canAssignUrgency) {
    return "Own consultation room queue + can mark urgent cases";
  }
  if (acc.role === "DOCTOR") {
    return "Own consultation room queue only";
  }
  return "Check-in, call next patient & generate patient links";
}

export default function LoginPage() {
  const router = useRouter();
  const [devAccounts, setDevAccounts] = useState<DevAccount[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingInId, setSigningInId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/dev-accounts", { cache: "no-store" })
      .then(async (res) => {
        if (!active) return;
        if (res.status === 404) {
          setDevAccounts(null);
        } else if (res.ok) {
          const data = (await res.json()) as { accounts: DevAccount[] };
          setDevAccounts(data.accounts);
        } else {
          setDevAccounts(null);
        }
      })
      .catch(() => {
        if (active) setDevAccounts(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleDevLogin = async (clerkUserId: string) => {
    setSigningInId(clerkUserId);
    setError(null);
    try {
      const res = await fetch("/api/auth/dev-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clerkUserId }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(body?.error?.message ?? "Unable to sign in.");
      }
      router.push("/queue");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setSigningInId(null);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f8fafc] px-4 py-12">
      <Link href="/" className="mb-6 flex items-center gap-2.5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
          <Activity className="h-5 w-5" />
        </div>
        <div>
          <p className="text-base font-semibold tracking-tight text-slate-900">
            FlowDesk
          </p>
          <p className="text-xs text-slate-500">Patient Flow Desk</p>
        </div>
      </Link>

      <Card className="w-full max-w-xl">
        <CardHeader>
          <div>
            <CardTitle className="text-lg">Choose a demo role</CardTitle>
            <p className="mt-1 text-[13px] text-slate-500">
              Try FlowDesk from the perspective of a Manager, Doctor, or Receptionist.
            </p>
          </div>
          {loading ? (
            <Badge tone="neutral">Loading...</Badge>
          ) : devAccounts ? (
            <Badge tone="amber">Local Demo</Badge>
          ) : (
            <Badge tone="blue">Sign In</Badge>
          )}
        </CardHeader>
        <CardContent>
          {loading ? (
            <LoadingState label="Preparing sign-in options..." />
          ) : devAccounts && devAccounts.length > 0 ? (
            <div className="space-y-4">
              {error ? (
                <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[13px] text-rose-700">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : null}
              <div className="space-y-2.5">
                {devAccounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-4 py-3.5 transition-colors hover:border-blue-300 hover:bg-blue-50/20"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <UserCheck className="h-4 w-4 shrink-0 text-blue-600" />
                        <p className="truncate text-[14px] font-semibold text-slate-900">
                          {acc.displayName.split(" (")[0]}
                        </p>
                        <Badge tone={acc.role === "MANAGER" ? "indigo" : acc.role === "DOCTOR" ? "teal" : "blue"}>
                          {roleLabel(acc.role)}
                        </Badge>
                        {acc.canAssignUrgency ? <Badge tone="rose">Can mark urgent</Badge> : null}
                      </div>
                      <p className="mt-1 pl-6 text-[12.5px] text-slate-600">
                        {roleSummary(acc)}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      disabled={signingInId !== null}
                      onClick={() => void handleDevLogin(acc.clerkUserId)}
                    >
                      {signingInId === acc.clerkUserId ? "Opening..." : "Enter"}
                    </Button>
                  </div>
                ))}
              </div>
              <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-500">
                Sample login selector is enabled only for local testing. Live deployments
                require verified staff sign-in and server-side permission checks.
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center py-6 text-center">
              <Shield className="h-8 w-8 text-blue-600" />
              <h2 className="mt-3 text-[15px] font-semibold text-slate-900">
                Staff Sign-In Required
              </h2>
              <p className="mt-1.5 max-w-sm text-[13px] text-slate-600">
                Please sign in with the invitation link provided by your clinic administrator.
              </p>
              <Link
                href="/"
                className="mt-5 rounded-xl border border-slate-200 px-4 py-2 text-[13px] font-medium text-slate-700 hover:bg-slate-50"
              >
                Back to home
              </Link>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
