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
      if (!patRes.ok) throw new Error(await readApiError(patRes, "Could not load patients."));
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
      setError(err instanceof Error ? err.message : "Could not load patients.");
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
      setToast({ kind: "error", message: await readApiError(res, "Could not add patient.") });
      return;
    }
    setCreatePatientOpen(false);
    setNewPatientName("");
    setToast({ kind: "success", message: "Patient added." });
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
      setToast({ kind: "error", message: await readApiError(res, "Could not create visit.") });
      return;
    }
    setVisitPatient(null);
    setToast({ kind: "success", message: "Visit created and added to the clinic list." });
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
    setToast({ kind: "success", message: "Patient checked in and ready for their first test." });
    await load();
  };

  const handleIssueToken = async (visitId: string) => {
    const res = await fetch(`/api/visits/${visitId}/status-token`, {
      method: "POST",
    });
    if (!res.ok) {
      setToast({ kind: "error", message: await readApiError(res, "Could not create status link.") });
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
      setToast({ kind: "error", message: await readApiError(res, "Could not remove link.") });
      return;
    }
    setToast({ kind: "success", message: "Patient link turned off." });
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight text-slate-900">
            Patients
          </h1>
          <p className="mt-1 text-[14px] text-slate-500">
            {total} sample patients · {testTypes.length} tests &amp; consultation services available.
          </p>
        </div>
        <Button onClick={() => setCreatePatientOpen(true)}>
          <UserPlus className="h-4 w-4" />
          New patient
        </Button>
      </div>

      {toast ? (
        <FeedbackToast kind={toast.kind} message={toast.message} onDismiss={() => setToast(null)} />
      ) : null}

      <Card>
        <CardHeader className="flex-wrap">
          <div className="relative w-full max-w-sm">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="search"
              aria-label="Search patients"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search by name or patient code..."
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-[13.5px] text-slate-900"
            />
          </div>
          <div className="flex items-center gap-2 text-[13px] text-slate-600">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <span className="tabular-nums px-1">Page {page}</span>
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
            <LoadingState label="Loading patients..." />
          ) : error ? (
            <div className="p-6">
              <ErrorBanner message={error} onRetry={() => void load()} />
            </div>
          ) : items.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No matching patients"
                description="Try a different search word or register a new patient."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-3.5">Patient</th>
                    <th className="px-5 py-3.5">Latest visit</th>
                    <th className="px-5 py-3.5">Tests &amp; progress</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[13.5px]">
                  {items.map((pat) => {
                    const v = pat.visits[0] ?? null;
                    const hasActiveToken = Boolean(v?.statusTokens && v.statusTokens.length > 0);
                    return (
                      <tr key={pat.id} className="hover:bg-slate-50/60">
                        <td className="whitespace-nowrap px-5 py-3.5">
                          <p className="font-semibold text-slate-900">{pat.displayName}</p>
                          <p className="text-xs text-slate-500">
                            {pat.publicCode} · {pat.phone ?? "No phone"}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5">
                          {v ? (
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-medium text-slate-900">{v.publicRef}</span>
                                <Badge tone={v.type === "APPOINTMENT" ? "indigo" : "neutral"}>
                                  {v.type === "APPOINTMENT" ? "Appointment" : "Walk-in"}
                                </Badge>
                              </div>
                              <p className="mt-0.5 text-xs text-slate-500">
                                {v.checkedInAt ? `Checked in at ${formatIstTime(v.checkedInAt)}` : "Not checked in yet"}
                              </p>
                            </div>
                          ) : (
                            <span className="text-slate-400">No visits yet</span>
                          )}
                        </td>
                        <td className="px-5 py-3.5">
                          {v ? (
                            <div className="flex flex-wrap gap-1.5">
                              {v.steps.map((s) => (
                                <div
                                  key={s.id}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-white px-2.5 py-1 text-xs"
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
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex flex-wrap justify-end gap-1.5">
                            <Button size="sm" variant="outline" onClick={() => setVisitPatient(pat)}>
                              <Plus className="h-3.5 w-3.5" />
                              New visit
                            </Button>
                            {v && v.status === "REGISTERED" ? (
                              <Button size="sm" variant="teal" onClick={() => void handleCheckIn(v.id)}>
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Check in
                              </Button>
                            ) : null}
                            {v ? (
                              <>
                                <Button size="sm" variant="outline" onClick={() => void handleIssueToken(v.id)}>
                                  <Link2 className="h-3.5 w-3.5" />
                                  Share link
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={!hasActiveToken}
                                  aria-label="Turn off patient status link"
                                  title={
                                    hasActiveToken
                                      ? "Turn off active patient link"
                                      : "No active link yet"
                                  }
                                  onClick={() => void handleRevokeToken(v.id)}
                                >
                                  <Trash2 className="h-4 w-4 text-rose-500" />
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

      {/* New Patient Modal */}
      <Modal
        open={createPatientOpen}
        title="Add a new patient"
        description="Use sample fictional names only — never enter real patient details."
        onClose={() => setCreatePatientOpen(false)}
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="pat-name" className="block text-[13px] font-medium text-slate-700">
              Full name (sample)
            </label>
            <input
              id="pat-name"
              value={newPatientName}
              onChange={(e) => setNewPatientName(e.target.value)}
              placeholder="e.g., Aarav Sharma"
              className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="pat-phone" className="block text-[13px] font-medium text-slate-700">
              Sample phone number
            </label>
            <input
              id="pat-phone"
              value={newPatientPhone}
              onChange={(e) => setNewPatientPhone(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCreatePatientOpen(false)}>Cancel</Button>
            <Button disabled={newPatientName.trim().length < 2} onClick={() => void handleCreatePatient()}>
              Save patient
            </Button>
          </div>
        </div>
      </Modal>

      {/* New Visit Modal */}
      <Modal
        open={visitPatient !== null}
        title={`New visit for ${visitPatient?.displayName ?? ""}`}
        description="Pick a visit type and the tests needed today."
        onClose={() => setVisitPatient(null)}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-[13px] font-medium text-slate-700">Visit type</label>
            <div className="mt-1.5 flex gap-2">
              {(["WALK_IN", "APPOINTMENT"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setVisitType(t)}
                  className={`flex-1 rounded-xl border px-3 py-2.5 text-[13px] font-medium cursor-pointer ${
                    visitType === t
                      ? "border-blue-500 bg-blue-50 text-blue-700"
                      : "border-slate-200 bg-white text-slate-700"
                  }`}
                >
                  {t === "WALK_IN" ? "Walk-in" : "Appointment (in 30 min)"}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="bundle-select" className="block text-[13px] font-medium text-slate-700">
              Services needed
            </label>
            <select
              id="bundle-select"
              value={selectedBundle}
              onChange={(e) =>
                setSelectedBundle(e.target.value as "CBC_ONLY" | "MULTI_DEP" | "CARDIO")
              }
              className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
            >
              <option value="MULTI_DEP">Blood test + Ultrasound, then Doctor consultation</option>
              <option value="CARDIO">ECG, then Doctor consultation</option>
              <option value="CBC_ONLY">Blood test (CBC) only</option>
            </select>
          </div>
          <label className="inline-flex items-center gap-2 text-[13px] text-slate-700">
            <input
              type="checkbox"
              checked={checkInNow}
              onChange={(e) => setCheckInNow(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            Check patient in right away
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setVisitPatient(null)}>Cancel</Button>
            <Button onClick={() => void handleCreateVisit()}>Create visit</Button>
          </div>
        </div>
      </Modal>

      {/* Public Status Link Modal */}
      <Modal
        open={tokenModal !== null}
        title="Private patient tracking link"
        description="Share this link with the patient so they can check wait estimates on their phone without showing personal details."
        onClose={() => setTokenModal(null)}
      >
        {tokenModal ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-teal-50 p-3.5 text-[13px] text-teal-900">
              <p className="font-semibold">Reference: {tokenModal.publicRef}</p>
              <p className="mt-0.5 text-teal-800">
                Link expires automatically at {formatIstTime(tokenModal.expiresAt)}.
                Creating a new link turns off the old one.
              </p>
            </div>
            <div className="break-all rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-800">
              {tokenModal.statusUrl}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => void navigator.clipboard?.writeText(tokenModal.statusUrl)}
              >
                Copy link
              </Button>
              <Link href={`/s/${tokenModal.token}`} target="_blank">
                <Button variant="teal">
                  Open patient view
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
