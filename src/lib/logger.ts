export type LogLevel = "info" | "warn" | "error";

export interface StructuredLogPayload {
  requestId?: string;
  route?: string;
  method?: string;
  actorRole?: string | null;
  outcome?: string;
  statusCode?: number;
  latencyMs?: number;
  code?: string;
  message: string;
  detail?: Record<string, string | number | boolean | null>;
}

const REDACTED_KEYS = new Set([
  "name",
  "displayName",
  "phone",
  "email",
  "token",
  "rawToken",
  "authorization",
  "cookie",
  "secret",
  "password",
  "pepper",
]);

function sanitizeDetail(
  detail?: Record<string, string | number | boolean | null>,
): Record<string, string | number | boolean | null> | undefined {
  if (!detail) return undefined;
  const clean: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(detail)) {
    clean[key] = REDACTED_KEYS.has(key) ? "[REDACTED]" : value;
  }
  return clean;
}

function writeLog(level: LogLevel, payload: StructuredLogPayload): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    requestId: payload.requestId ?? null,
    route: payload.route ?? null,
    method: payload.method ?? null,
    actorRole: payload.actorRole ?? null,
    outcome: payload.outcome ?? null,
    statusCode: payload.statusCode ?? null,
    latencyMs: payload.latencyMs ?? null,
    code: payload.code ?? null,
    message: payload.message,
    detail: sanitizeDetail(payload.detail),
  };

  const line = `${JSON.stringify(entry)}\n`;
  if (level === "error") {
    process.stderr.write(line);
  } else {
    process.stdout.write(line);
  }
}

export const logger = {
  info(payload: StructuredLogPayload): void {
    writeLog("info", payload);
  },
  warn(payload: StructuredLogPayload): void {
    writeLog("warn", payload);
  },
  error(payload: StructuredLogPayload): void {
    writeLog("error", payload);
  },
};
