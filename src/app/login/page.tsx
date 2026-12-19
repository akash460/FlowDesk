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
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#f6f8fb] px-4 py-12">
      <Link href="/" className="mb-6 flex items-center gap-2.5">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0f172a] text-white">
          <Activity className="h-5 w-5 text-blue-400" />
        </div>
        <div>
          <p className="text-base font-semibold tracking-tight text-slate-900">
            FlowDesk
          </p>
          <p className="text-[11px] text-slate-500">The Intelligent Queue</p>
        </div>
      </Link>

      <Card className="w-full max-w-xl">
        <CardHeader>
          <div>
            <CardTitle className="text-base">Staff Sign In</CardTitle>
            <p className="mt-1 text-xs text-slate-500">
              All permissions are verified against the PostgreSQL StaffUser table on every API request.
            </p>
          </div>
          {loading ? (
            <Badge tone="neutral">Loading...</Badge>
          ) : devAccounts ? (
            <Badge tone="amber">Local Dev Stub</Badge>
          ) : (
            <Badge tone="blue">Clerk Auth</Badge>
          )}
        </CardHeader>
        <CardContent>
          {loading ? (
            <LoadingState label="Checking authentication configuration..." />
          ) : devAccounts && devAccounts.length > 0 ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="font-semibold">Development-only session selector</p>
                <p className="mt-0.5 leading-relaxed">
                  Active strictly because <code>NODE_ENV=development</code> and{" "}
                  <code>DEV_AUTH_STUB=true</code>. Startup validation rejects this flag in any
                  test or production build. Permissions are still read from PostgreSQL on every request.
                </p>
              </div>
              {error ? (
                <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : null}
              <div className="space-y-2">
                {devAccounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 transition-colors hover:border-blue-300"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <UserCheck className="h-4 w-4 shrink-0 text-slate-400" />
                        <p className="truncate text-sm font-medium text-slate-900">
                          {acc.displayName}
                        </p>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5 pl-6">
                        <Badge tone={acc.role === "MANAGER" ? "indigo" : acc.role === "DOCTOR" ? "teal" : "blue"}>
                          {acc.role}
                        </Badge>
                        {acc.canAssignUrgency ? (
                          <Badge tone="rose">canAssignUrgency = true</Badge>
                        ) : (
                          <Badge tone="neutral">No urgency perm</Badge>
                        )}
                        {acc.demoReviewer ? <Badge tone="amber">Demo Reviewer</Badge> : null}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      disabled={signingInId !== null}
                      onClick={() => void handleDevLogin(acc.clerkUserId)}
                    >
                      {signingInId === acc.clerkUserId ? "Entering..." : "Continue"}
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center py-6 text-center">
              <Shield className="h-8 w-8 text-blue-600" />
              <h2 className="mt-3 text-sm font-semibold text-slate-900">
                Clerk Authentication Required
              </h2>
              <p className="mt-1.5 max-w-sm text-xs text-slate-600">
                This environment uses Clerk staff authentication. Configure Clerk keys in the
                environment and use the invitation link provisioned for your StaffUser account.
              </p>
              <Link
                href="/"
                className="mt-5 rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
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
