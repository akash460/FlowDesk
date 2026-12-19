import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { isDevAuthStubEnabled } from "@/lib/env";
import { ApiError, createRequestId, jsonError } from "@/lib/security/http";

export async function GET() {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    if (!isDevAuthStubEnabled()) {
      throw new ApiError(404, "NOT_FOUND", "Not found.");
    }
    const db = getDb();
    const accounts = await db.staffUser.findMany({
      where: { active: true },
      orderBy: [{ role: "asc" }, { displayName: "asc" }],
      select: {
        id: true,
        clerkUserId: true,
        displayName: true,
        role: true,
        canAssignUrgency: true,
        demoReviewer: true,
        doctorResourceId: true,
      },
    });
    return NextResponse.json({ accounts });
  } catch (err) {
    return jsonError(err, requestId, "/api/auth/dev-accounts", startedAt);
  }
}
