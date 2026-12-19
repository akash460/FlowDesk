import { NextResponse } from "next/server";
import type { VisitType } from "@prisma/client";
import { requireRole, requireStaffOrDemoReviewer } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  assertSameOrigin,
  createRequestId,
  jsonError,
  parsePagination,
  parseStrictJson,
} from "@/lib/security/http";
import { createVisitSchema } from "@/lib/validation/schemas";
import { getOperationalContext } from "@/server/services/clockService";
import { createVisitWithSteps } from "@/server/services/patientVisitService";

export async function GET(request: Request) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    const { demoScopeOnly } = await requireStaffOrDemoReviewer([
      "RECEPTIONIST",
      "MANAGER",
    ]);
    const url = new URL(request.url);
    const { page, pageSize, skip } = parsePagination(url.searchParams);
    const typeFilter = url.searchParams.get("type");
    const db = getDb();
    const context = await getOperationalContext(db);

    const where = {
      visitDay: context.dayKey,
      ...(demoScopeOnly && context.activeRunId
        ? { simulationRunId: context.activeRunId }
        : {}),
      ...(typeFilter === "APPOINTMENT" || typeFilter === "WALK_IN"
        ? { type: typeFilter as VisitType }
        : {}),
    };

    const [items, total] = await Promise.all([
      db.visit.findMany({
        where,
        orderBy: [{ appointmentAt: "asc" }, { createdAt: "desc" }],
        skip,
        take: pageSize,
        include: {
          patient: { select: { id: true, publicCode: true, displayName: true } },
          steps: {
            include: { testType: true, dependencies: true },
            orderBy: { createdAt: "asc" },
          },
          statusTokens: {
            where: { revokedAt: null },
            select: { id: true, expiresAt: true },
            take: 1,
          },
        },
      }),
      db.visit.count({ where }),
    ]);

    return NextResponse.json({
      items,
      operationalNow: context.operationalNow.toISOString(),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (err) {
    return jsonError(err, requestId, "/api/visits", startedAt);
  }
}

export async function POST(request: Request) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    assertSameOrigin(request);
    const staff = await requireRole(["RECEPTIONIST", "MANAGER"]);
    const body = await parseStrictJson(request, createVisitSchema);
    const visit = await createVisitWithSteps(body, staff);
    return NextResponse.json({ visit }, { status: 201 });
  } catch (err) {
    return jsonError(err, requestId, "/api/visits", startedAt);
  }
}
