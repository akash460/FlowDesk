"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ExternalLink,
  Link2,
  Plus,
  Search,
  Trash2,
  UserPlus,
} from "lucide-react";
import { Badge, StepStatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Modal } from "@/components/ui/modal";
import {
  EmptyState,
  ErrorBanner,
  FeedbackToast,
  LoadingState,
} from "@/components/ui/states";
import { formatIstTime, readApiError } from "@/lib/format";

interface VisitStepSummary {
  id: string;
  status: string;
  testType: { code: string; name: string };
}

interface VisitSummary {
  id: string;
  publicRef: string;
  type: "APPOINTMENT" | "WALK_IN";
  status: string;
  appointmentAt: string | null;
  checkedInAt: string | null;
  steps: VisitStepSummary[];
  statusTokens?: Array<{ id: string }>;
}

interface PatientItem {
  id: string;
  publicCode: string;
  displayName: string;
  phone: string | null;
  visits: VisitSummary[];
}

interface TestTypeItem {
  code: string;
  name: string;
  resourceCategory: "DOCTOR" | "STATION";
  expectedDurationMinutes: number;
}

export default function PatientsPage() {
  const [items, setItems] = useState<PatientItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "success" | "error"; message: string } | null>(null);

  const [testTypes, setTestTypes] = useState<TestTypeItem[]>([]);
  const [createPatientOpen, setCreatePatientOpen] = useState(false);
  const [newPatientName, setNewPatientName] = useState("");
  const [newPatientPhone, setNewPatientPhone] = useState("00000-00123");

  const [visitPatient, setVisitPatient] = useState<PatientItem | null>(null);
  const [visitType, setVisitType] = useState<"WALK_IN" | "APPOINTMENT">("WALK_IN");
  const [selectedBundle, setSelectedBundle] = useState<"CBC_ONLY" | "MULTI_DEP" | "CARDIO">("MULTI_DEP");
  const [checkInNow, setCheckInNow] = useState(true);

  const [tokenModal, setTokenModal] = useState<{
    publicRef: string;
    token: string;
    statusUrl: string;
    expiresAt: string;
  } | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const params = new URLSearchParams({ page: String(page), pageSize: "20" });
      if (search.trim()) params.set("search", search.trim());
      const [patRes, ttRes] = await Promise.all([
        fetch(`/api/patients?${params.toString()}`, { cache: "no-store" }),
        fetch("/api/test-types", { cache: "no-store" }),
      ]);
      if (!patRes.ok) throw new Error(await readApiError(patRes, "Failed to load patients."));
      const patJson = (await patRes.json()) as {
        items: PatientItem[];
        pagination: { total: number };
      };
      setItems(patJson.items);
      setTotal(patJson.pagination.total);
      if (ttRes.ok) {
        const ttJson = (await ttRes.json()) as { items: TestTypeItem[] };
        setTestTypes(ttJson.items);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load patients.");
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreatePatient = async () => {
    if (newPatientName.trim().length < 2) return;
    const res = await fetch("/api/patients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        displayName: newPatientName.trim(),
        phone: newPatientPhone.trim() || undefined,
      }),
    });
    if (!res.ok) {
      setToast({ kind: "error", message: await readApiError(res, "Failed to create patient.") });
      return;
    }
    setCreatePatientOpen(false);
    setNewPatientName("");
    setToast({ kind: "success", message: "Fictional patient registered." });
    await load();
  };

  const handleCreateVisit = async () => {
    if (!visitPatient) return;
    const steps =
      selectedBundle === "CBC_ONLY"
        ? [{ localKey: "s1", testTypeCode: "CBC", dependsOnKeys: [] }]
        : selectedBundle === "CARDIO"
          ? [
              { localKey: "s1", testTypeCode: "ECG", dependsOnKeys: [] },
              { localKey: "s2", testTypeCode: "CONSULT", dependsOnKeys: ["s1"] },
            ]
          : [
              { localKey: "s1", testTypeCode: "CBC", dependsOnKeys: [] },
              { localKey: "s2", testTypeCode: "USG", dependsOnKeys: [] },
              { localKey: "s3", testTypeCode: "CONSULT", dependsOnKeys: ["s1", "s2"] },
            ];

    const appointmentAt =
      visitType === "APPOINTMENT"
        ? new Date(Date.now() + 30 * 60_000).toISOString()
        : undefined;

    const res = await fetch("/api/visits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        patientId: visitPatient.id,
        type: visitType,
        ...(appointmentAt ? { appointmentAt } : {}),
        checkInNow,
        steps,
      }),
    });
    if (!res.ok) {
      setToast({ kind: "error", message: await readApiError(res, "Failed to create visit.") });
      return;
    }
    setVisitPatient(null);
    setToast({ kind: "success", message: "Visit and multi-test steps created." });
    await load();
  };

  const handleCheckIn = async (visitId: string) => {
    const res = await fetch(`/api/visits/${visitId}/check-in`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      setToast({ kind: "error", message: await readApiError(res, "Check-in failed.") });
      return;
    }
    setToast({ kind: "success", message: "Patient checked in; eligible steps marked READY." });
    await load();
  };

  const handleIssueToken = async (visitId: string) => {
    const res = await fetch(`/api/visits/${visitId}/status-token`, {
      method: "POST",
    });
    if (!res.ok) {
      setToast({ kind: "error", message: await readApiError(res, "Could not generate link.") });
      return;
    }
    const data = (await res.json()) as {
      publicRef: string;
      token: string;
      statusUrl: string;
      expiresAt: string;
    };
    setTokenModal(data);
    await load();
  };

  const handleRevokeToken = async (visitId: string) => {
    const res = await fetch(`/api/visits/${visitId}/status-token`, {
      method: "DELETE",
    });
    if (!res.ok) {
      setToast({ kind: "error", message: await readApiError(res, "Could not revoke link.") });
      return;
    }
    setToast({ kind: "success", message: "Status link revoked (old link now returns 404)." });
    await load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Patients &amp; Visits
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {total} fictional patient records · {testTypes.length} active diagnostic services.
          </p>
        </div>
        <Button onClick={() => setCreatePatientOpen(true)}>
          <UserPlus className="h-4 w-4" />
          New Fictional Patient
        </Button>
      </div>

      {toast ? (
        <FeedbackToast kind={toast.kind} message={toast.message} onDismiss={() => setToast(null)} />
      ) : null}

      <Card>
        <CardHeader>
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search by code (PT-...) or fictional name..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-sm text-slate-900"
            />
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <span className="tabular-nums">Page {page}</span>
            <Button
              variant="outline"
              size="sm"
              disabled={page * 20 >= total}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <LoadingState />
          ) : error ? (
            <div className="p-5">
              <ErrorBanner message={error} onRetry={() => void load()} />
            </div>
          ) : items.length === 0 ? (
            <div className="p-5">
              <EmptyState title="No patients found" description="Try another search query or register a fictional patient." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <th className="px-4 py-3">Patient</th>
                    <th className="px-4 py-3">Latest Visit</th>
                    <th className="px-4 py-3">Service Steps &amp; Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((pat) => {
                    const v = pat.visits[0] ?? null;
                    return (
                      <tr key={pat.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{pat.displayName}</p>
                          <p className="font-mono text-[11px] text-slate-500">
                            {pat.publicCode} · {pat.phone ?? "No phone"}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          {v ? (
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono font-medium text-slate-800">{v.publicRef}</span>
                                <Badge tone={v.type === "APPOINTMENT" ? "indigo" : "neutral"}>
                                  {v.type}
                                </Badge>
                              </div>
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                {v.status} · {v.checkedInAt ? `In ${formatIstTime(v.checkedInAt)}` : "Not checked in"}
                              </p>
                            </div>
                          ) : (
                            <span className="text-slate-400">No visits</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {v ? (
                            <div className="flex flex-wrap gap-1.5">
                              {v.steps.map((s) => (
                                <div
                                  key={s.id}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5"
                                >
                                  <span className="font-medium text-slate-700">{s.testType.code}</span>
                                  <StepStatusBadge status={s.status} />
                                </div>
                              ))}
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <Button size="sm" variant="outline" onClick={() => setVisitPatient(pat)}>
                              <Plus className="h-3 w-3" />
                              Add Visit
                            </Button>
                            {v && v.status === "REGISTERED" ? (
                              <Button size="sm" variant="teal" onClick={() => void handleCheckIn(v.id)}>
                                <CheckCircle2 className="h-3 w-3" />
                                Check In
                              </Button>
                            ) : null}
                            {v ? (
                              <>
                                <Button size="sm" variant="outline" onClick={() => void handleIssueToken(v.id)}>
                                  <Link2 className="h-3 w-3" />
                                  Status Link
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={!v.statusTokens || v.statusTokens.length === 0}
                                  aria-label="Revoke active status link"
                                  title={
                                    v.statusTokens && v.statusTokens.length > 0
                                      ? "Revoke active status link"
                                      : "No active status link to revoke"
                                  }
                                  onClick={() => void handleRevokeToken(v.id)}
                                >
                                  <Trash2 className="h-3 w-3 text-rose-500" />
                                </Button>
                              </>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* New Fictional Patient Modal */}
      <Modal
        open={createPatientOpen}
        title="Register Fictional Patient"
        description="Use fictional details only — no real patient information."
        onClose={() => setCreatePatientOpen(false)}
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="pat-name" className="block text-xs font-medium text-slate-700">
              Display name (fictional)
            </label>
            <input
              id="pat-name"
              value={newPatientName}
              onChange={(e) => setNewPatientName(e.target.value)}
              placeholder="e.g., Aarav Demo"
              className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="pat-phone" className="block text-xs font-medium text-slate-700">
              Fake phone reference
            </label>
            <input
              id="pat-phone"
              value={newPatientPhone}
              onChange={(e) => setNewPatientPhone(e.target.value)}
              className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCreatePatientOpen(false)}>Cancel</Button>
            <Button disabled={newPatientName.trim().length < 2} onClick={() => void handleCreatePatient()}>
              Save Patient
            </Button>
          </div>
        </div>
      </Modal>

      {/* New Visit Modal */}
      <Modal
        open={visitPatient !== null}
        title={`Create Visit — ${visitPatient?.displayName ?? ""}`}
        description="Choose a single service or a multi-test dependency bundle."
        onClose={() => setVisitPatient(null)}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700">Visit type</label>
            <div className="mt-1.5 flex gap-2">
              {(["WALK_IN", "APPOINTMENT"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setVisitType(t)}
                  className={`flex-1 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer ${
                    visitType === t
                      ? "border-blue-500 bg-blue-50 text-blue-700"
                      : "border-slate-200 bg-white text-slate-700"
                  }`}
                >
                  {t === "WALK_IN" ? "Walk-in" : "Appointment (+30m)"}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="bundle-select" className="block text-xs font-medium text-slate-700">
              Service bundle
            </label>
            <select
              id="bundle-select"
              value={selectedBundle}
              onChange={(e) =>
                setSelectedBundle(e.target.value as "CBC_ONLY" | "MULTI_DEP" | "CARDIO")
              }
              className="mt-1.5 h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
            >
              <option value="MULTI_DEP">CBC + Ultrasound → Doctor Consultation (blocked dependency)</option>
              <option value="CARDIO">ECG → Doctor Consultation</option>
              <option value="CBC_ONLY">Complete Blood Count only</option>
            </select>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={checkInNow}
              onChange={(e) => setCheckInNow(e.target.checked)}
            />
            Check patient in immediately (unlocks eligible steps)
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setVisitPatient(null)}>Cancel</Button>
            <Button onClick={() => void handleCreateVisit()}>Create Visit</Button>
          </div>
        </div>
      </Modal>

      {/* Public Status Link Modal */}
      <Modal
        open={tokenModal !== null}
        title="Patient Live Status Link (Shown Once)"
        description="Raw token is hashed with HMAC-SHA256 in PostgreSQL and never stored in plaintext. Regenerating revokes the previous link."
        onClose={() => setTokenModal(null)}
      >
        {tokenModal ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-teal-200 bg-teal-50 p-3 text-xs text-teal-900">
              <p className="font-semibold">Public Reference: {tokenModal.publicRef}</p>
              <p className="mt-1">
                Expires (wall-clock): {formatIstTime(tokenModal.expiresAt)} IST — immune to simulated clock advances.
              </p>
            </div>
            <div className="break-all rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800">
              {tokenModal.statusUrl}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => void navigator.clipboard?.writeText(tokenModal.statusUrl)}
              >
                Copy URL
              </Button>
              <Link href={`/s/${tokenModal.token}`} target="_blank">
                <Button variant="teal">
                  Preview Patient Page
                  <ExternalLink className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
