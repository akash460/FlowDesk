import { NextResponse } from "next/server";
import { requireStaffOrDemoReviewer } from "@/lib/auth";
import { createRequestId, jsonError } from "@/lib/security/http";
import { getOverviewSummary } from "@/server/services/insightsService";

export async function GET() {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    await requireStaffOrDemoReviewer(["RECEPTIONIST", "DOCTOR", "MANAGER"]);
    const summary = await getOverviewSummary();
    return NextResponse.json(summary);
  } catch (err) {
    return jsonError(err, requestId, "/api/overview", startedAt);
  }
}
