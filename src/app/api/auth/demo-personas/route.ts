import { NextResponse } from "next/server";
import {
  DEMO_PERSONA_PREFIX,
  requireBaseStaff,
} from "@/lib/auth";
import { getDb } from "@/lib/db";
import { isDemoModeEnabled } from "@/lib/env";
import { ApiError, createRequestId, jsonError } from "@/lib/security/http";

export async function GET() {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    if (!isDemoModeEnabled()) {
      throw new ApiError(404, "NOT_FOUND", "Not found.");
    }
    const baseStaff = await requireBaseStaff();
    if (!baseStaff.demoReviewer) {
      throw new ApiError(
        403,
        "FORBIDDEN",
        "Only authorized demo reviewer accounts may list demo roles.",
      );
    }

    const db = getDb();
    const personas = await db.staffUser.findMany({
      where: {
        active: true,
        clerkUserId: { startsWith: DEMO_PERSONA_PREFIX },
      },
      orderBy: [{ role: "asc" }, { displayName: "asc" }],
      select: {
        clerkUserId: true,
        displayName: true,
        role: true,
        canAssignUrgency: true,
        demoReviewer: true,
      },
    });

    return NextResponse.json({
      base: {
        clerkUserId: baseStaff.clerkUserId,
        displayName: baseStaff.displayName,
        role: baseStaff.role,
        canAssignUrgency: baseStaff.canAssignUrgency,
      },
      personas: personas.filter((p) => p.clerkUserId !== baseStaff.clerkUserId),
    });
  } catch (err) {
    return jsonError(err, requestId, "/api/auth/demo-personas", startedAt);
  }
}
