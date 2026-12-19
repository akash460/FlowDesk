import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { createRequestId, jsonError } from "@/lib/security/http";

export async function GET() {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    await requireRole(["MANAGER"]);
    const db = getDb();
    const staff = await db.staffUser.findMany({
      orderBy: [{ role: "asc" }, { displayName: "asc" }],
      select: {
        id: true,
        displayName: true,
        role: true,
        active: true,
        canAssignUrgency: true,
        demoReviewer: true,
        accessExpiresAt: true,
        doctorResourceId: true,
      },
    });
    return NextResponse.json({ items: staff });
  } catch (err) {
    return jsonError(err, requestId, "/api/staff", startedAt);
  }
}
