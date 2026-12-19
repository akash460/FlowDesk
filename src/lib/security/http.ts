import crypto from "node:crypto";
import { NextResponse } from "next/server";
import type { ZodType, ZodTypeDef } from "zod";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";

export class ApiError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function createRequestId(): string {
  return crypto.randomUUID();
}

export function jsonError(
  err: unknown,
  requestId: string,
  route: string,
  startedAtMs?: number,
  actorRole?: string | null,
): NextResponse {
  const latencyMs = startedAtMs !== undefined ? Date.now() - startedAtMs : undefined;

  if (err instanceof ApiError) {
    logger.warn({
      requestId,
      route,
      actorRole: actorRole ?? null,
      statusCode: err.statusCode,
      code: err.code,
      outcome: "error",
      latencyMs,
      message: err.message,
    });
    return NextResponse.json(
      {
        error: {
          code: err.code,
          message: err.message,
          requestId,
        },
      },
      { status: err.statusCode },
    );
  }

  // Never leak stack traces, SQL text, internal IDs, or Prisma errors to clients.
  logger.error({
    requestId,
    route,
    actorRole: actorRole ?? null,
    statusCode: 500,
    code: "INTERNAL_ERROR",
    outcome: "error",
    latencyMs,
    message: err instanceof Error ? err.message : "Unhandled server error",
  });

  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred.",
        requestId,
      },
    },
    { status: 500 },
  );
}

/**
 * Verifies Origin (or Referer fallback) matches configured APP_URL on mutating requests.
 * Rejects cross-origin state-changing requests with 403.
 */
export function assertSameOrigin(request: Request): void {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return;
  }

  const appOrigin = new URL(getEnv().APP_URL).origin;
  const originHeader = request.headers.get("origin");
  if (originHeader) {
    let parsedOrigin: string | null = null;
    try {
      parsedOrigin = new URL(originHeader).origin;
    } catch {
      parsedOrigin = null;
    }
    if (parsedOrigin !== appOrigin) {
      throw new ApiError(403, "INVALID_ORIGIN", "Cross-origin mutation rejected.");
    }
    return;
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader) {
    let parsedReferer: string | null = null;
    try {
      parsedReferer = new URL(refererHeader).origin;
    } catch {
      parsedReferer = null;
    }
    if (parsedReferer !== appOrigin) {
      throw new ApiError(403, "INVALID_ORIGIN", "Cross-origin mutation rejected.");
    }
    return;
  }

  // Check Host header when neither Origin nor Referer is provided (e.g., server-side fetch / API tests)
  const hostHeader = request.headers.get("host");
  const expectedHost = new URL(getEnv().APP_URL).host;
  if (hostHeader && hostHeader !== expectedHost) {
    throw new ApiError(403, "INVALID_ORIGIN", "Mismatched Host header rejected.");
  }
}

const MAX_BODY_BYTES = 65_536; // 64 KB hard limit

export async function parseStrictJson<Output, Def extends ZodTypeDef, Input>(
  request: Request,
  schema: ZodType<Output, Def, Input>,
): Promise<Output> {
  const contentLength = request.headers.get("content-length");
  if (contentLength && Number(contentLength) > MAX_BODY_BYTES) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Request body exceeds allowed size.");
  }

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Request body exceeds allowed size.");
  }

  let raw: unknown;
  try {
    raw = text.length > 0 ? JSON.parse(text) : {};
  } catch {
    throw new ApiError(400, "INVALID_JSON", "Malformed JSON request body.");
  }

  const result = schema.safeParse(raw);
  if (!result.success) {
    const fields = result.error.issues
      .map((i) => (i.path.length > 0 ? i.path.join(".") : i.code))
      .slice(0, 6)
      .join(", ");
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      `Invalid request fields: ${fields || "payload rejected"}`,
    );
  }
  return result.data;
}

export interface PaginationParams {
  page: number;
  pageSize: number;
  skip: number;
}

export function parsePagination(searchParams: URLSearchParams): PaginationParams {
  const rawPage = searchParams.get("page");
  const rawSize = searchParams.get("pageSize");

  const page = rawPage ? Number(rawPage) : 1;
  const pageSize = rawSize ? Number(rawSize) : 25;

  if (!Number.isInteger(page) || page < 1) {
    throw new ApiError(400, "INVALID_PAGINATION", "page must be a positive integer.");
  }
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new ApiError(
      400,
      "INVALID_PAGINATION",
      "pageSize must be an integer between 1 and 100.",
    );
  }

  return { page, pageSize, skip: (page - 1) * pageSize };
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() ?? "unknown";
  }
  return request.headers.get("x-real-ip") ?? "unknown";
}
