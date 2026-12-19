import { NextResponse } from "next/server";
import { requireStaffOrDemoReviewer } from "@/lib/auth";
import { ApiError, createRequestId, jsonError } from "@/lib/security/http";
import { getRecommendationForResource } from "@/server/services/queueService";

export async function GET(request: Request) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    const { staff } = await requireStaffOrDemoReviewer([
      "RECEPTIONIST",
      "DOCTOR",
      "MANAGER",
    ]);
    const url = new URL(request.url);
    const resourceId = url.searchParams.get("resourceId");
    if (!resourceId) {
      throw new ApiError(400, "MISSING_RESOURCE_ID", "resourceId query param is required.");
    }
    const result = await getRecommendationForResource(resourceId, staff);
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err, requestId, "/api/queue/recommend", startedAt);
  }
}
