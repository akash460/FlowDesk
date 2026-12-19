import { NextResponse } from "next/server";
import { requireDemoReviewerOrManager } from "@/lib/auth";
import {
  assertSameOrigin,
  createRequestId,
  jsonError,
  parseStrictJson,
} from "@/lib/security/http";
import { triggerScenarioSchema } from "@/lib/validation/schemas";
import { triggerChaosScenario } from "@/server/services/simulationService";

export async function POST(request: Request) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    assertSameOrigin(request);
    const { staff } = await requireDemoReviewerOrManager();
    const body = await parseStrictJson(request, triggerScenarioSchema);
    const result = await triggerChaosScenario(body, staff);
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err, requestId, "/api/simulation/scenarios", startedAt);
  }
}
