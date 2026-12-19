import { NextResponse } from "next/server";
import { requireDemoReviewerOrManager } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { assertSameOrigin, createRequestId, jsonError } from "@/lib/security/http";
import { runAndPersistComparison } from "@/server/services/simulationService";

export async function GET() {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    await requireDemoReviewerOrManager();
    const db = getDb();
    const runs = await db.simulationRun.findMany({
      orderBy: { createdAt: "desc" },
      take: 10,
    });
    return NextResponse.json({
      runs,
      disclaimer:
        "Simulation results on fictional sample data; not production or clinical outcome evidence.",
    });
  } catch (err) {
    return jsonError(err, requestId, "/api/simulation/comparison", startedAt);
  }
}

export async function POST(request: Request) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    assertSameOrigin(request);
    await requireDemoReviewerOrManager();
    const result = await runAndPersistComparison();
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return jsonError(err, requestId, "/api/simulation/comparison", startedAt);
  }
}
