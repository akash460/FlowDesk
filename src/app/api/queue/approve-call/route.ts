import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import {
  assertSameOrigin,
  createRequestId,
  jsonError,
  parseStrictJson,
} from "@/lib/security/http";
import { approveCallSchema } from "@/lib/validation/schemas";
import { approveAndCallNext } from "@/server/services/queueService";

export async function POST(request: Request) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    assertSameOrigin(request);
    const staff = await requireRole(["RECEPTIONIST", "DOCTOR", "MANAGER"]);
    const body = await parseStrictJson(request, approveCallSchema);
    const result = await approveAndCallNext(body, staff);
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    return jsonError(err, requestId, "/api/queue/approve-call", startedAt);
  }
}
