import { NextResponse } from "next/server";
import { requireDemoReviewerOrManager } from "@/lib/auth";
import { createRequestId, jsonError } from "@/lib/security/http";
import { getOperationalContext } from "@/server/services/clockService";

export async function GET() {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    await requireDemoReviewerOrManager();
    const clock = await getOperationalContext();
    return NextResponse.json({
      mode: clock.mode,
      dayKey: clock.dayKey,
      operationalNow: clock.operationalNow.toISOString(),
      activeRunId: clock.activeRunId,
      snapshotName: clock.snapshotName,
    });
  } catch (err) {
    return jsonError(err, requestId, "/api/simulation/state", startedAt);
  }
}
