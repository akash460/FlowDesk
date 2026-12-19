import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import {
  assertSameOrigin,
  createRequestId,
  jsonError,
  parseStrictJson,
} from "@/lib/security/http";
import { updateUrgencyPermissionSchema } from "@/lib/validation/schemas";
import { updateStaffUrgencyPermission } from "@/server/services/queueService";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    assertSameOrigin(request);
    const staff = await requireRole(["MANAGER"]);
    const { id } = await context.params;
    const body = await parseStrictJson(request, updateUrgencyPermissionSchema);
    const updated = await updateStaffUrgencyPermission(id, body, staff);
    return NextResponse.json({ staff: updated });
  } catch (err) {
    return jsonError(err, requestId, "/api/staff/[id]/urgency-permission", startedAt);
  }
}
