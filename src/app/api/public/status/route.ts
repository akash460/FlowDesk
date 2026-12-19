import { NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { getPublicStatusResponseHeaders } from "@/lib/security/headers";
import {
  ApiError,
  createRequestId,
  getClientIp,
  jsonError,
} from "@/lib/security/http";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { hashPublicToken } from "@/lib/security/tokens";
import { resolvePublicStatusByToken } from "@/server/services/patientVisitService";

export async function GET(request: Request) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  const route = "/api/public/status";

  try {
    const url = new URL(request.url);
    const rawToken = url.searchParams.get("token") ?? "";
    const env = getEnv();
    const ip = getClientIp(request);

    // Rate-limit both by client IP and by token hash (wall-clock window, DB-backed).
    await enforceRateLimit(
      `pub:ip:${ip}`,
      env.RATE_LIMIT_MAX_PER_IP,
      env.RATE_LIMIT_WINDOW_SECONDS,
    );

    if (!rawToken || rawToken.length < 20 || rawToken.length > 128) {
      throw new ApiError(404, "NOT_FOUND", "Status link not found.");
    }

    const tokenHash = hashPublicToken(rawToken);
    await enforceRateLimit(
      `pub:tok:${tokenHash.slice(0, 24)}`,
      env.RATE_LIMIT_MAX_PER_TOKEN,
      env.RATE_LIMIT_WINDOW_SECONDS,
    );

    const payload = await resolvePublicStatusByToken(rawToken);
    return NextResponse.json(payload, {
      status: 200,
      headers: getPublicStatusResponseHeaders(),
    });
  } catch (err) {
    const response = jsonError(err, requestId, route, startedAt, null);
    for (const [k, v] of Object.entries(getPublicStatusResponseHeaders())) {
      response.headers.set(k, v);
    }
    return response;
  }
}
