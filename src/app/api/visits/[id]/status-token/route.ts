import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import { assertSameOrigin, createRequestId, jsonError } from "@/lib/security/http";
import {
  issueOrRegeneratePublicStatusToken,
  revokePublicStatusTokens,
} from "@/server/services/patientVisitService";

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
    const result = await issueOrRegeneratePublicStatusToken(id, staff);
    const appUrl = getEnv().APP_URL.replace(/\/$/, "");
    return NextResponse.json(
      {
        publicRef: result.publicRef,
        token: result.rawToken,
        statusUrl: `${appUrl}/s/${result.rawToken}`,
        expiresAt: result.expiresAt.toISOString(),
        note: "Store or share this link now; the raw token is hashed server-side and cannot be retrieved again.",
      },
      { status: 201 },
    );
  } catch (err) {
    return jsonError(err, requestId, "/api/visits/[id]/status-token", startedAt);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    assertSameOrigin(request);
    const staff = await requireRole(["RECEPTIONIST", "MANAGER"]);
    const { id } = await context.params;
    await revokePublicStatusTokens(id, staff);
    return NextResponse.json({ revoked: true });
  } catch (err) {
    return jsonError(err, requestId, "/api/visits/[id]/status-token", startedAt);
  }
}
