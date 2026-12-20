import { NextResponse } from "next/server";
import { requireStaffWithDemoContext } from "@/lib/auth";
import { isDemoModeEnabled, isDevAuthStubEnabled } from "@/lib/env";
import { createRequestId, jsonError } from "@/lib/security/http";

export async function GET() {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    const { staff, baseStaff, canSwitchDemoRoles } =
      await requireStaffWithDemoContext();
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
      demoSwitcher: {
        enabled: canSwitchDemoRoles,
        baseDisplayName: baseStaff.displayName,
        activeClerkUserId: staff.clerkUserId,
      },
    });
  } catch (err) {
    return jsonError(err, requestId, "/api/auth/me", startedAt);
  }
}
