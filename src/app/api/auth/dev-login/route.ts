import { NextResponse } from "next/server";
import { DEV_AUTH_COOKIE_NAME } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { isDevAuthStubEnabled } from "@/lib/env";
import {
  ApiError,
  assertSameOrigin,
  createRequestId,
  jsonError,
  parseStrictJson,
} from "@/lib/security/http";
import { devAuthLoginSchema } from "@/lib/validation/schemas";

export async function POST(request: Request) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    if (!isDevAuthStubEnabled()) {
      throw new ApiError(404, "NOT_FOUND", "Not found.");
    }
    assertSameOrigin(request);
    const body = await parseStrictJson(request, devAuthLoginSchema);

    const db = getDb();
    const user = await db.staffUser.findUnique({
      where: { clerkUserId: body.clerkUserId },
      select: {
        id: true,
        clerkUserId: true,
        displayName: true,
        role: true,
        active: true,
        canAssignUrgency: true,
        demoReviewer: true,
      },
    });
    if (!user || !user.active) {
      throw new ApiError(403, "FORBIDDEN", "Staff account unavailable.");
    }

    const response = NextResponse.json({
      staff: {
        id: user.id,
        displayName: user.displayName,
        role: user.role,
        canAssignUrgency: user.canAssignUrgency,
        demoReviewer: user.demoReviewer,
      },
    });
    response.cookies.set(DEV_AUTH_COOKIE_NAME, user.clerkUserId, {
      httpOnly: true,
      sameSite: "lax",
      secure: false, // dev-only local HTTP; route returns 404 outside development
      path: "/",
      maxAge: 60 * 60 * 24,
    });
    return response;
  } catch (err) {
    return jsonError(err, requestId, "/api/auth/dev-login", startedAt);
  }
}
