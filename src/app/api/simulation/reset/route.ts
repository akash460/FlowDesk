import { NextResponse } from "next/server";
import { requireDemoReviewerOrManager } from "@/lib/auth";
import {
  assertSameOrigin,
  createRequestId,
  jsonError,
  parseStrictJson,
} from "@/lib/security/http";
import { resetDemoSchema } from "@/lib/validation/schemas";
import { resetDemoBaseline } from "@/server/services/simulationService";

export async function POST(request: Request) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    assertSameOrigin(request);
    const { staff } = await requireDemoReviewerOrManager();
    const body = await parseStrictJson(request, resetDemoSchema);
    const result = await resetDemoBaseline(body.snapshot, staff);
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err, requestId, "/api/simulation/reset", startedAt);
  }
}
