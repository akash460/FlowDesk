import { NextResponse } from "next/server";
import { assertDoctorResourceScope, requireRole } from "@/lib/auth";
import {
  ApiError,
  assertSameOrigin,
  createRequestId,
  jsonError,
  parseStrictJson,
} from "@/lib/security/http";
import { updateResourceStatusSchema } from "@/lib/validation/schemas";
import { updateResourceAvailability } from "@/server/services/resourceService";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    assertSameOrigin(request);
    const staff = await requireRole(["MANAGER", "DOCTOR"]);
    const { id } = await context.params;
    if (staff.role === "DOCTOR") {
      assertDoctorResourceScope(staff, id);
    }
    const body = await parseStrictJson(request, updateResourceStatusSchema);
    if (staff.role === "DOCTOR" && body.status === "DOWN") {
      throw new ApiError(403, "FORBIDDEN", "Only Managers may mark a station DOWN.");
    }
    const resource = await updateResourceAvailability(id, body, staff);
    return NextResponse.json({ resource });
  } catch (err) {
    return jsonError(err, requestId, "/api/resources/[id]/status", startedAt);
  }
}
