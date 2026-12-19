import { NextResponse } from "next/server";
import type { StepStatus } from "@prisma/client";
import { requireStaffOrDemoReviewer } from "@/lib/auth";
import { ApiError, createRequestId, jsonError } from "@/lib/security/http";
import { getQueueOverviewForStaff } from "@/server/services/queueService";

const ALLOWED_STATUSES = new Set([
  "BLOCKED",
  "WAITING",
  "READY",
  "CALLED",
  "IN_PROGRESS",
  "COMPLETED",
  "NO_SHOW",
  "CANCELLED",
  "SKIPPED",
]);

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
    const statusParam = url.searchParams.get("status");
    if (statusParam && !ALLOWED_STATUSES.has(statusParam)) {
      throw new ApiError(400, "INVALID_STATUS", "Unknown status filter.");
    }
    const visitTypeParam = url.searchParams.get("visitType");
    if (
      visitTypeParam &&
      visitTypeParam !== "APPOINTMENT" &&
      visitTypeParam !== "WALK_IN"
    ) {
      throw new ApiError(400, "INVALID_VISIT_TYPE", "Unknown visitType filter.");
    }
    const limitParam = url.searchParams.get("limit");
    const limit = limitParam ? Number(limitParam) : 100;
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw new ApiError(400, "INVALID_PAGINATION", "limit must be between 1 and 100.");
    }

    const data = await getQueueOverviewForStaff(staff, {
      testTypeCode: url.searchParams.get("testTypeCode") || undefined,
      status: statusParam ? (statusParam as StepStatus) : undefined,
      visitType: visitTypeParam ? (visitTypeParam as "APPOINTMENT" | "WALK_IN") : undefined,
      resourceId: url.searchParams.get("resourceId") || undefined,
      prolongedOnly: url.searchParams.get("prolongedOnly") === "true",
      urgentOnly: url.searchParams.get("urgentOnly") === "true",
      limit,
    });
    return NextResponse.json(data);
  } catch (err) {
    return jsonError(err, requestId, "/api/queue", startedAt);
  }
}
