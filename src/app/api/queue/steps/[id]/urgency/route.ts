import { NextResponse } from "next/server";
import { requireUrgencyPermission } from "@/lib/auth";
import {
  assertSameOrigin,
  createRequestId,
  jsonError,
  parseStrictJson,
} from "@/lib/security/http";
import { setUrgencySchema } from "@/lib/validation/schemas";
import { setStepUrgency } from "@/server/services/queueService";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    assertSameOrigin(request);
    const staff = await requireUrgencyPermission();
    const { id } = await context.params;
    const body = await parseStrictJson(request, setUrgencySchema);
    const step = await setStepUrgency(id, body, staff);
    return NextResponse.json({ step });
  } catch (err) {
    return jsonError(err, requestId, "/api/queue/steps/[id]/urgency", startedAt);
  }
}
