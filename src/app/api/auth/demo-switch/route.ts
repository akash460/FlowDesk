import { NextResponse } from "next/server";
import {
  DEMO_PERSONA_COOKIE_NAME,
  assertDemoPersonaSwitchAllowed,
  assertStaffRecordValid,
  requireBaseStaff,
} from "@/lib/auth";
import { wallClockNow } from "@/lib/clock";
import { getDb } from "@/lib/db";
import { isDemoModeEnabled, isDevelopmentEnv } from "@/lib/env";
import {
  ApiError,
  assertSameOrigin,
  createRequestId,
  jsonError,
  parseStrictJson,
} from "@/lib/security/http";
import { demoSwitchSchema } from "@/lib/validation/schemas";

export async function POST(request: Request) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    if (!isDemoModeEnabled()) {
      throw new ApiError(404, "NOT_FOUND", "Not found.");
    }
    assertSameOrigin(request);
    const body = await parseStrictJson(request, demoSwitchSchema);
    const baseStaff = await requireBaseStaff();

    // Clearing back to the reviewer's own identity is allowed for authorized reviewers.
    if (body.clerkUserId === null || body.clerkUserId === baseStaff.clerkUserId) {
      assertDemoPersonaSwitchAllowed(baseStaff, null);

      const db = getDb();
      await db.eventLog.create({
        data: {
          actorId: baseStaff.id,
          actorRole: baseStaff.role,
          entityType: "StaffUser",
          entityId: baseStaff.id,
          eventType: "DEMO_PERSONA_SWITCHED",
          reason: "Demo reviewer returned to default reviewer role",
          metadata: {
            targetClerkUserId: baseStaff.clerkUserId,
            targetRole: baseStaff.role,
          },
          occurredAt: wallClockNow(),
          simulationRunId: null,
        },
      });

      const response = NextResponse.json({
        ok: true,
        activeRole: baseStaff.role,
        activeClerkUserId: baseStaff.clerkUserId,
      });
      response.cookies.set(DEMO_PERSONA_COOKIE_NAME, "", {
        httpOnly: true,
        sameSite: "lax",
        secure: !isDevelopmentEnv(),
        path: "/",
        maxAge: 0,
      });
      return response;
    }

    const db = getDb();
    const targetRow = await db.staffUser.findUnique({
      where: { clerkUserId: body.clerkUserId },
    });
    if (!targetRow) {
      throw new ApiError(404, "NOT_FOUND", "Demo role not found.");
    }

    const targetPersona = assertStaffRecordValid(targetRow);
    assertDemoPersonaSwitchAllowed(baseStaff, targetPersona);

    await db.eventLog.create({
      data: {
        actorId: baseStaff.id,
        actorRole: baseStaff.role,
        entityType: "StaffUser",
        entityId: targetPersona.id,
        eventType: "DEMO_PERSONA_SWITCHED",
        reason: "Demo reviewer switched preview role",
        metadata: {
          targetClerkUserId: targetPersona.clerkUserId,
          targetRole: targetPersona.role,
          targetCanAssignUrgency: targetPersona.canAssignUrgency,
        },
        occurredAt: wallClockNow(),
        simulationRunId: null,
      },
    });

    const response = NextResponse.json({
      ok: true,
      activeRole: targetPersona.role,
      activeClerkUserId: targetPersona.clerkUserId,
    });
    response.cookies.set(DEMO_PERSONA_COOKIE_NAME, targetPersona.clerkUserId, {
      httpOnly: true,
      sameSite: "lax",
      secure: !isDevelopmentEnv(),
      path: "/",
      maxAge: 60 * 60 * 24,
    });
    return response;
  } catch (err) {
    return jsonError(err, requestId, "/api/auth/demo-switch", startedAt);
  }
}
