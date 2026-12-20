const IST_TZ = "Asia/Kolkata";

export function formatIstTime(isoString: string | null | undefined): string {
  if (!isoString) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(isoString));
}

export function formatIstDateTime(isoString: string | null | undefined): string {
  if (!isoString) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST_TZ,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(isoString));
}

export function formatFriendlyDay(dayKey: string): string {
  const [y, m, d] = dayKey.split("-").map(Number);
  if (!y || !m || !d) return dayKey;
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST_TZ,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(Date.UTC(y, m - 1, d, 6, 0)));
}

export function formatMinutesFromMidnight(minutes: number): string {
  const hh = Math.floor(minutes / 60);
  const mm = String(minutes % 60).padStart(2, "0");
  const period = hh >= 12 ? "PM" : "AM";
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return `${h12}:${mm} ${period}`;
}

const EVENT_LABELS: Record<string, string> = {
  BASELINE_SEEDED: "Sample clinic day loaded",
  DEMO_BASELINE_RESET: "Demo reset to clean start",
  CALL_NEXT_APPROVED: "Patient called to room",
  RECOMMENDATION_OVERRIDDEN_AND_CALLED: "Manager picked another patient",
  STEP_STARTED: "Service started",
  STEP_COMPLETED: "Service finished",
  STEP_UNLOCKED_READY: "Follow-up test unlocked",
  NO_SHOW_HOLD_EXPIRED: "Call window expired (missed call)",
  NO_SHOW_RECORDED: "Marked as missed call",
  NO_SHOW_REQUEUED: "Returning patient added back",
  URGENCY_ASSIGNED: "Marked urgent by authorised staff",
  URGENCY_REMOVED: "Urgent flag removed",
  URGENCY_PERMISSION_CHANGED: "Staff urgency permission updated",
  PATIENT_CREATED: "New patient added",
  VISIT_CREATED: "New visit created",
  VISIT_CHECKED_IN: "Patient checked in",
  APPOINTMENT_CHECKED_IN_LATE: "Late arrival switched to walk-in",
  APPOINTMENT_CANCELLED: "Appointment cancelled",
  APPOINTMENT_RESCHEDULED: "Appointment rescheduled",
  APPOINTMENT_REBOOKED: "Appointment rebooked",
  PUBLIC_STATUS_TOKEN_ISSUED: "Patient status link created",
  PUBLIC_STATUS_TOKEN_REVOKED: "Patient status link revoked",
  DOCTOR_DELAY_RECORDED: "Doctor delay logged",
  RESOURCE_OUTAGE_RECORDED: "Room marked offline",
  RESOURCE_STATUS_UPDATED: "Room status updated",
  RESOURCE_RECOVERED: "Room or doctor available again",
  REASSIGNMENT_APPROVED: "Patient moved to another room",
  SIMULATED_CLOCK_ADVANCED: "Demo clock moved forward",
  CHAOS_BURST_15: "Test: 15 walk-ins added",
  CHAOS_URGENT_INSERT: "Test: urgent case added",
  CHAOS_OVERRUN_RECORDED: "Test: 40-min overrun logged",
  CHAOS_NO_SHOW_READY_TO_REQUEUE: "Test: missed-call case added",
  EARLY_FIT_APPROVED: "Early arrival seen in open slot",
  STAFF_AUTO_PROVISIONED_FROM_INVITE: "Invited staff account activated",
};

export function formatEventLabel(eventType: string): string {
  return EVENT_LABELS[eventType] ?? eventType.replaceAll("_", " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());
}

export async function readApiError(res: Response, fallback: string): Promise<string> {
  try {
    const json = (await res.json()) as { error?: { message?: string } };
    return json?.error?.message ?? fallback;
  } catch {
    return fallback;
  }
}
