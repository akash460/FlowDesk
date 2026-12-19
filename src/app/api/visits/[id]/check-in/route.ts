import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import {
  assertSameOrigin,
  createRequestId,
  jsonError,
  parseStrictJson,
} from "@/lib/security/http";
import { checkInVisit } from "@/server/services/patientVisitService";

const bodySchema = z
  .object({
    rebookToWalkIn: z.boolean().optional(),
  })
  .strict();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    assertSameOrigin(request);
    const staff = await requireRole(["RECEPTIONIST", "MANAGER"]);
    const { id } = await context.params;
    const body = await parseStrictJson(request, bodySchema);
    const visit = await checkInVisit(id, staff, body.rebookToWalkIn ?? false);
    return NextResponse.json({ visit });
  } catch (err) {
    return jsonError(err, requestId, "/api/visits/[id]/check-in", startedAt);
  }
}
