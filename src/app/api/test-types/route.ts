import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { createRequestId, jsonError } from "@/lib/security/http";

export async function GET() {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    await requireStaff();
    const db = getDb();
    const testTypes = await db.testType.findMany({
      where: { active: true },
      orderBy: [{ resourceCategory: "asc" }, { name: "asc" }],
    });
    return NextResponse.json({ items: testTypes });
  } catch (err) {
    return jsonError(err, requestId, "/api/test-types", startedAt);
  }
}
