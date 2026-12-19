import { NextResponse } from "next/server";
import { requireStaffOrDemoReviewer } from "@/lib/auth";
import { createRequestId, jsonError } from "@/lib/security/http";
import { getManagerInsights } from "@/server/services/insightsService";

export async function GET() {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    await requireStaffOrDemoReviewer(["MANAGER"]);
    const insights = await getManagerInsights();
    return NextResponse.json(insights);
  } catch (err) {
    return jsonError(err, requestId, "/api/insights", startedAt);
  }
}
