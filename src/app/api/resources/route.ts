import { NextResponse } from "next/server";
import { requireStaffOrDemoReviewer } from "@/lib/auth";
import { createRequestId, jsonError } from "@/lib/security/http";
import { listResourcesWithImpact } from "@/server/services/resourceService";

export async function GET() {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    const { staff } = await requireStaffOrDemoReviewer([
      "RECEPTIONIST",
      "DOCTOR",
      "MANAGER",
    ]);
    const items = await listResourcesWithImpact(staff);
    return NextResponse.json({ items });
  } catch (err) {
    return jsonError(err, requestId, "/api/resources", startedAt);
  }
}
