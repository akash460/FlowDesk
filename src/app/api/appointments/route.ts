import { NextResponse } from "next/server";
import { requireStaffOrDemoReviewer } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { createRequestId, jsonError, parsePagination } from "@/lib/security/http";
import { getOperationalContext } from "@/server/services/clockService";
import { loadActivePolicy } from "@/server/domain-mappers";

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
    const db = getDb();
    const context = await getOperationalContext(db);
    const policy = await loadActivePolicy(db);
    const where = {
      visitDay: context.dayKey,
      type: "APPOINTMENT" as const,
      ...(demoScopeOnly && context.activeRunId
        ? { simulationRunId: context.activeRunId }
        : {}),
    };

    const [items, total] = await Promise.all([
      db.visit.findMany({
        where,
        orderBy: [{ appointmentAt: "asc" }, { id: "asc" }],
        skip,
        take: pageSize,
        include: {
          patient: { select: { id: true, publicCode: true, displayName: true } },
          steps: { include: { testType: true } },
        },
      }),
      db.visit.count({ where }),
    ]);

    const nowMs = context.operationalNow.getTime();
    const enriched = items.map((v) => {
      const apptMs = v.appointmentAt?.getTime() ?? null;
      const checkInMs = v.checkedInAt?.getTime() ?? null;
      let latenessState: "ON_TIME" | "EARLY" | "LATE" | "PENDING" | "CANCELLED" = "PENDING";
      if (v.status === "CANCELLED") {
        latenessState = "CANCELLED";
      } else if (apptMs != null) {
        const earlyStart = apptMs - policy.earlyAppointmentWindowMinutes * 60_000;
        const graceEnd = apptMs + policy.appointmentGraceMinutes * 60_000;
        const refMs = checkInMs ?? nowMs;
        if (v.convertedToWalkInAt || refMs > graceEnd) {
          latenessState = "LATE";
        } else if (checkInMs && checkInMs < earlyStart) {
          latenessState = "EARLY";
        } else if (checkInMs) {
          latenessState = "ON_TIME";
        }
      }
      return { ...v, latenessState };
    });

    return NextResponse.json({
      items: enriched,
      operationalNow: context.operationalNow.toISOString(),
      policyGraceMinutes: policy.appointmentGraceMinutes,
      policyEarlyWindowMinutes: policy.earlyAppointmentWindowMinutes,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (err) {
    return jsonError(err, requestId, "/api/appointments", startedAt);
  }
}
