import { NextResponse } from "next/server";
import { DEV_AUTH_COOKIE_NAME } from "@/lib/auth";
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
    return response;
  } catch (err) {
    return jsonError(err, requestId, "/api/auth/dev-logout", startedAt);
  }
}
