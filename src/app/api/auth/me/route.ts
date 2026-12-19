import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth";
import { isDemoModeEnabled, isDevAuthStubEnabled } from "@/lib/env";
import { createRequestId, jsonError } from "@/lib/security/http";

export async function GET() {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    const staff = await requireStaff();
    return NextResponse.json({
      staff: {
        id: staff.id,
        displayName: staff.displayName,
        role: staff.role,
        canAssignUrgency: staff.canAssignUrgency,
        demoReviewer: staff.demoReviewer,
        doctorResourceId: staff.doctorResourceId,
        accessExpiresAt: staff.accessExpiresAt?.toISOString() ?? null,
      },
      flags: {
        demoMode: isDemoModeEnabled(),
        devAuthStub: isDevAuthStubEnabled(),
      },
    });
  } catch (err) {
    return jsonError(err, requestId, "/api/auth/me", startedAt);
  }
}
