export const DEFAULT_OPERATIONAL_TIMEZONE = "Asia/Kolkata";

export type OperationalClockSource = {
  mode: "REAL" | "DEMO";
  simulatedAt: Date | null;
};

/**
 * Wall-clock time is always real server UTC time.
 * Use ONLY for audit metadata, sessions, token expiry, reviewer access expiry, and rate limiting.
 */
export function wallClockNow(): Date {
  return new Date();
}

/**
 * Operational time drives appointments, check-ins, eligible waits, calls, no-show holds,
 * outages, delays, and ETAs. In DEMO mode, it returns the database-persisted simulated time.
 * The pure scheduling engine never calls this directly — callers inject the resulting Date.
 */
export function resolveOperationalNow(source: OperationalClockSource): Date {
  if (source.mode === "DEMO" && source.simulatedAt !== null) {
    return new Date(source.simulatedAt.getTime());
  }
  return wallClockNow();
}

/**
 * Formats a UTC instant for display in the centre's operational timezone (Asia/Kolkata).
 */
export function formatOperationalTime(
  instant: Date,
  timeZone: string = DEFAULT_OPERATIONAL_TIMEZONE,
): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(instant);
}

export function formatOperationalDateTime(
  instant: Date,
  timeZone: string = DEFAULT_OPERATIONAL_TIMEZONE,
): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(instant);
}

export function formatOperationalDateKey(
  instant: Date,
  timeZone: string = DEFAULT_OPERATIONAL_TIMEZONE,
): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const year = parts.find((part) => part.type === "year")?.value ?? "2026";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

/**
 * Constructs a UTC Date representing HH:MM on the given YYYY-MM-DD date in IST (+05:30).
 * Keeps demo day anchor deterministic regardless of host OS timezone.
 */
export function makeIstInstant(dateKey: string, hour: number, minute: number): Date {
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  return new Date(`${dateKey}T${hh}:${mm}:00+05:30`);
}
