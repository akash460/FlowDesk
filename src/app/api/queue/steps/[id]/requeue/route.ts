import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import {
  assertSameOrigin,
  createRequestId,
  jsonError,
  parseStrictJson,
} from "@/lib/security/http";
import { stepVersionSchema } from "@/lib/validation/schemas";
import { requeueNoShowStep } from "@/server/services/queueService";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    assertSameOrigin(request);
    const staff = await requireRole(["RECEPTIONIST", "MANAGER"]);
    const { id } = await context.params;
    const body = await parseStrictJson(request, stepVersionSchema);
    const step = await requeueNoShowStep(id, body.expectedVersion, staff, body.reason);
    return NextResponse.json({ step });
  } catch (err) {
    return jsonError(err, requestId, "/api/queue/steps/[id]/requeue", startedAt);
  }
}
