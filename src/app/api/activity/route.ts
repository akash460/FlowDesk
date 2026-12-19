import { NextResponse } from "next/server";
import { requireStaffOrDemoReviewer } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { createRequestId, jsonError, parsePagination } from "@/lib/security/http";
import { getOperationalContext } from "@/server/services/clockService";

export async function GET(request: Request) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    const { demoScopeOnly } = await requireStaffOrDemoReviewer(["MANAGER"]);
    const url = new URL(request.url);
    const { page, pageSize, skip } = parsePagination(url.searchParams);
    const eventType = url.searchParams.get("eventType")?.trim() || undefined;

    const db = getDb();
    const context = await getOperationalContext(db);
    const where = {
      ...(demoScopeOnly && context.activeRunId
        ? { simulationRunId: context.activeRunId }
        : {}),
      ...(eventType ? { eventType } : {}),
    };

    const [items, total] = await Promise.all([
      db.eventLog.findMany({
        where,
        orderBy: [{ recordedAt: "desc" }, { id: "desc" }],
        skip,
        take: pageSize,
        include: {
          actor: { select: { displayName: true, role: true } },
        },
      }),
      db.eventLog.count({ where }),
    ]);

    return NextResponse.json({
      items: items.map((e) => ({
        id: e.id,
        eventType: e.eventType,
        entityType: e.entityType,
        entityId: e.entityId,
        reason: e.reason,
        metadata: e.metadata,
        actorName: e.actor?.displayName ?? "System",
        actorRole: e.actorRole ?? "SYSTEM",
        occurredAt: e.occurredAt.toISOString(),
        recordedAt: e.recordedAt.toISOString(),
        simulationRunId: e.simulationRunId,
      })),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (err) {
    return jsonError(err, requestId, "/api/activity", startedAt);
  }
}
