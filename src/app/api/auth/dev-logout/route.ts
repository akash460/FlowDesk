import { NextResponse } from "next/server";
import {
  DEMO_PERSONA_COOKIE_NAME,
  DEV_AUTH_COOKIE_NAME,
} from "@/lib/auth";
import { isDevelopmentEnv } from "@/lib/env";
import { assertSameOrigin, createRequestId, jsonError } from "@/lib/security/http";

export async function POST(request: Request) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    assertSameOrigin(request);
    const response = NextResponse.json({ ok: true });
    response.cookies.set(DEV_AUTH_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    response.cookies.set(DEMO_PERSONA_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: !isDevelopmentEnv(),
      path: "/",
      maxAge: 0,
    });
    return response;
  } catch (err) {
    return jsonError(err, requestId, "/api/auth/dev-logout", startedAt);
  }
}
