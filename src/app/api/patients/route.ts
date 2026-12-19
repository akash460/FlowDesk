import { NextResponse } from "next/server";
import { requireRole, requireStaffOrDemoReviewer } from "@/lib/auth";
import {
  assertSameOrigin,
  createRequestId,
  jsonError,
  parsePagination,
  parseStrictJson,
} from "@/lib/security/http";
import { createPatientSchema } from "@/lib/validation/schemas";
import { createPatient, listPatients } from "@/server/services/patientVisitService";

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
    const search = url.searchParams.get("search")?.trim() || undefined;
    const { items, total } = await listPatients({
      search,
      skip,
      pageSize,
      demoScopeOnly,
    });
    return NextResponse.json({
      items,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (err) {
    return jsonError(err, requestId, "/api/patients", startedAt);
  }
}

export async function POST(request: Request) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    assertSameOrigin(request);
    const staff = await requireRole(["RECEPTIONIST", "MANAGER"]);
    const body = await parseStrictJson(request, createPatientSchema);
    const patient = await createPatient(body, staff);
    return NextResponse.json({ patient }, { status: 201 });
  } catch (err) {
    return jsonError(err, requestId, "/api/patients", startedAt);
  }
}
