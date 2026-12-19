import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import {
  assertSameOrigin,
  createRequestId,
  jsonError,
  parseStrictJson,
} from "@/lib/security/http";
import { reassignStepSchema } from "@/lib/validation/schemas";
import { approveReassignment } from "@/server/services/resourceService";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    assertSameOrigin(request);
    const staff = await requireRole(["MANAGER"]);
    const { id } = await context.params;
    const body = await parseStrictJson(request, reassignStepSchema);
    const step = await approveReassignment(id, body, staff);
    return NextResponse.json({ step });
  } catch (err) {
    return jsonError(err, requestId, "/api/queue/steps/[id]/reassign", startedAt);
  }
}
