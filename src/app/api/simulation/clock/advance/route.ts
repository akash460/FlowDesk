import { NextResponse } from "next/server";
import { requireDemoReviewerOrManager } from "@/lib/auth";
import {
  assertSameOrigin,
  createRequestId,
  jsonError,
  parseStrictJson,
} from "@/lib/security/http";
import { advanceClockSchema } from "@/lib/validation/schemas";
import { advanceSimulatedClock } from "@/server/services/simulationService";

export async function POST(request: Request) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    assertSameOrigin(request);
    const { staff } = await requireDemoReviewerOrManager();
    const body = await parseStrictJson(request, advanceClockSchema);
    const result = await advanceSimulatedClock(body.minutes, staff);
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err, requestId, "/api/simulation/clock/advance", startedAt);
  }
}
