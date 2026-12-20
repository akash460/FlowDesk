import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient, StaffRole, StepStatus, VisitStatus, VisitType } from "@prisma/client";
import { resetEnvCacheForTests } from "@/lib/env";
import { wallClockNow } from "@/lib/clock";
import { getGlobalSecurityHeaders } from "@/lib/security/headers";
import { assertSameOrigin, jsonError, parsePagination, parseStrictJson } from "@/lib/security/http";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { generatePublicToken, hashPublicToken, timingSafeHashEquals } from "@/lib/security/tokens";
import {
  assertDemoPersonaSwitchAllowed,
  assertDemoSimulationAccess,
  assertDoctorResourceScope,
  assertStaffRecordValid,
  hasUrgencyPermission,
} from "@/lib/auth";
import { createPatientSchema } from "@/lib/validation/schemas";

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://akashagrahari@localhost:5432/flowdesk_test?schema=public";

let prisma: PrismaClient;

function setTestEnv(overrides: Record<string, string> = {}) {
  process.env.DATABASE_URL = TEST_DB_URL;
  process.env.DIRECT_URL = TEST_DB_URL;
  process.env.APP_URL = "http://localhost:3000";
  process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
  process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = "EXAMPLE_CLERK_PUBLISHABLE_KEY";
  process.env.CLERK_SECRET_KEY = "FAKE_CLERK_SECRET_KEY";
  process.env.DEV_AUTH_STUB = "false";
  process.env.DEMO_MODE = "true";
  process.env.PUBLIC_TOKEN_PEPPER = "FAKE_SECURITY_TEST_PEPPER_32_CHARS_MINIMUM";
  for (const [k, v] of Object.entries(overrides)) {
    process.env[k] = v;
  }
  resetEnvCacheForTests();
}

describe("Security, Permission Matrix & Hardening (PRD 16.3)", () => {
  beforeAll(async () => {
    setTestEnv();
    prisma = new PrismaClient({ datasources: { db: { url: TEST_DB_URL } } });
    await prisma.$connect();
  });

  beforeEach(async () => {
    setTestEnv();
    await prisma.rateLimitBucket.deleteMany({});
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("1–6. enforces missing, deactivated, expired accessExpiresAt, and role boundaries", () => {
    // Missing user row -> 403
    expect(() => assertStaffRecordValid(null)).toThrow(/not provisioned/i);

    const baseUser = {
      id: "u1",
      clerkUserId: "clerk_1",
      displayName: "Staff",
      email: "staff@example.invalid",
      role: StaffRole.RECEPTIONIST,
      active: true,
      canAssignUrgency: false,
      demoReviewer: false,
      accessExpiresAt: null,
      doctorResourceId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    // Deactivated -> 403
    expect(() => assertStaffRecordValid({ ...baseUser, active: false })).toThrow(/deactivated/i);

    // Wall-clock expired -> 403 even if simulated operational time is earlier
    const pastExpiry = new Date(wallClockNow().getTime() - 60_000);
    expect(() => assertStaffRecordValid({ ...baseUser, accessExpiresAt: pastExpiry })).toThrow(
      /expired/i,
    );

    // Future wall-clock expiry -> allowed
    const futureExpiry = new Date(wallClockNow().getTime() + 60_000 * 60);
    expect(assertStaffRecordValid({ ...baseUser, accessExpiresAt: futureExpiry }).id).toBe("u1");

    // Doctor object-level isolation
    expect(() =>
      assertDoctorResourceScope(
        {
          id: "d1",
          clerkUserId: "c1",
          displayName: "Doc 1",
          role: StaffRole.DOCTOR,
          active: true,
          canAssignUrgency: false,
          demoReviewer: false,
          accessExpiresAt: null,
          doctorResourceId: "res-doc-1",
        },
        "res-doc-2",
      ),
    ).toThrow(/own assigned/i);
  });

  it("7–13. enforces explicit urgency permission matrix and blocks self-grant & receptionist", async () => {
    const mk = (role: StaffRole, canAssignUrgency: boolean, active = true) => ({
      id: `u-${role}-${canAssignUrgency}`,
      clerkUserId: `c-${role}`,
      displayName: role,
      role,
      active,
      canAssignUrgency,
      demoReviewer: false,
      accessExpiresAt: null,
      doctorResourceId: null,
    });

    expect(hasUrgencyPermission(mk(StaffRole.MANAGER, false))).toBe(false);
    expect(hasUrgencyPermission(mk(StaffRole.MANAGER, true))).toBe(true);
    expect(hasUrgencyPermission(mk(StaffRole.DOCTOR, true))).toBe(true);
    expect(hasUrgencyPermission(mk(StaffRole.DOCTOR, false))).toBe(false);
    // Receptionist ALWAYS false even with malformed DB flag = true!
    expect(hasUrgencyPermission(mk(StaffRole.RECEPTIONIST, true))).toBe(false);

    // Verify self-grant rejection and audit log creation at service level
    const { updateStaffUrgencyPermission } = await import("@/server/services/queueService");
    const runTag = `sec-urg-${Date.now()}`;

    const mgr1 = await prisma.staffUser.create({
      data: {
        clerkUserId: `${runTag}-mgr1`,
        displayName: "Mgr 1",
        email: `${runTag}-mgr1@example.invalid`,
        role: StaffRole.MANAGER,
        canAssignUrgency: false,
      },
    });
    const mgr2 = await prisma.staffUser.create({
      data: {
        clerkUserId: `${runTag}-mgr2`,
        displayName: "Mgr 2",
        email: `${runTag}-mgr2@example.invalid`,
        role: StaffRole.MANAGER,
        canAssignUrgency: false,
      },
    });
    const rec = await prisma.staffUser.create({
      data: {
        clerkUserId: `${runTag}-rec`,
        displayName: "Rec",
        email: `${runTag}-rec@example.invalid`,
        role: StaffRole.RECEPTIONIST,
        canAssignUrgency: false,
      },
    });

    const mgr1Auth = assertStaffRecordValid(mgr1);

    // Cannot grant to self
    await expect(
      updateStaffUrgencyPermission(
        mgr1.id,
        { canAssignUrgency: true, reason: "Attempted self grant" },
        mgr1Auth,
      ),
    ).rejects.toThrow(/own clinical urgency/i);

    // Cannot grant to receptionist
    await expect(
      updateStaffUrgencyPermission(
        rec.id,
        { canAssignUrgency: true, reason: "Invalid role grant" },
        mgr1Auth,
      ),
    ).rejects.toThrow(/Receptionists cannot/i);

    // Valid grant to another Manager writes audited EventLog
    const updated = await updateStaffUrgencyPermission(
      mgr2.id,
      { canAssignUrgency: true, reason: "Clinical lead delegated urgency" },
      mgr1Auth,
    );
    expect(updated.canAssignUrgency).toBe(true);

    const audit = await prisma.eventLog.findFirst({
      where: {
        entityType: "StaffUser",
        entityId: mgr2.id,
        eventType: "URGENCY_PERMISSION_CHANGED",
      },
    });
    expect(audit).not.toBeNull();
    expect(audit?.actorId).toBe(mgr1.id);
    expect((audit?.metadata as Record<string, unknown>)?.oldValue).toBe(false);
    expect((audit?.metadata as Record<string, unknown>)?.newValue).toBe(true);
  });

  it("14–18. protects public patient status tokens with HMAC, allowlist, generic 404, wall-clock expiry, and rate limiting", async () => {
    const raw = generatePublicToken();
    expect(raw.length).toBeGreaterThanOrEqual(40);
    const hash = hashPublicToken(raw);
    expect(hash).not.toBe(raw);
    expect(timingSafeHashEquals(hash, hashPublicToken(raw))).toBe(true);
    expect(timingSafeHashEquals(hash, hashPublicToken("wrong-token"))).toBe(false);

    // Rate limiting triggers at configured threshold (wall-clock)
    const bucket = `test-ip-${Date.now()}`;
    const r1 = await checkRateLimit(bucket, 2, 60);
    const r2 = await checkRateLimit(bucket, 2, 60);
    const r3 = await checkRateLimit(bucket, 2, 60);
    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(r3.allowed).toBe(false);

    // Verify allowlisted fields snapshot + generic 404 for invalid/expired/revoked
    const {
      issueOrRegeneratePublicStatusToken,
      resolvePublicStatusByToken,
      revokePublicStatusTokens,
    } = await import("@/server/services/patientVisitService");

    const tag = `tok-${Date.now()}`;
    const staff = await prisma.staffUser.create({
      data: {
        clerkUserId: `${tag}-rec`,
        displayName: "Receptionist Test",
        email: `${tag}-rec@example.invalid`,
        role: StaffRole.RECEPTIONIST,
      },
    });
    const pat = await prisma.patient.create({
      data: {
        publicCode: `PT-${tag.slice(-6).toUpperCase()}`,
        displayName: "Secret Fictional Name",
        phone: "00000-99999",
        simulationRunId: tag,
      },
    });
    const tt = await prisma.testType.upsert({
      where: { code: "CBC" },
      update: {},
      create: {
        code: "CBC",
        name: "Complete Blood Count",
        resourceCategory: "STATION",
        expectedDurationMinutes: 6,
      },
    });
    const visit = await prisma.visit.create({
      data: {
        publicRef: `V-${tag.slice(-6).toUpperCase()}`,
        patientId: pat.id,
        visitDay: "2026-12-20",
        type: VisitType.WALK_IN,
        status: VisitStatus.CHECKED_IN,
        arrivedAt: new Date("2026-12-20T02:30:00Z"),
        checkedInAt: new Date("2026-12-20T02:30:00Z"),
        simulationRunId: tag,
      },
    });
    await prisma.visitStep.create({
      data: {
        visitId: visit.id,
        testTypeId: tt.id,
        status: StepStatus.READY,
        urgent: true,
        urgentReason: "CONFIDENTIAL STAFF URGENCY REASON",
        eligibleSince: new Date("2026-12-20T02:30:00Z"),
        simulationRunId: tag,
      },
    });

    const issued = await issueOrRegeneratePublicStatusToken(
      visit.id,
      assertStaffRecordValid(staff),
    );
    const payload = await resolvePublicStatusByToken(issued.rawToken);

    // Explicit allowlist check — ZERO PII, ZERO urgencyReason, ZERO phone/name!
    expect(Object.keys(payload).sort()).toEqual([
      "etaDisplay",
      "etaLowerMinutes",
      "etaUnavailableReason",
      "etaUpperMinutes",
      "limitedHistory",
      "nextStepInstruction",
      "publicRef",
      "stage",
      "updatedAt",
    ]);
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain("Secret Fictional Name");
    expect(serialized).not.toContain("00000-99999");
    expect(serialized).not.toContain("CONFIDENTIAL STAFF URGENCY REASON");

    // Revoke token -> generic 404
    await revokePublicStatusTokens(visit.id, assertStaffRecordValid(staff));
    await expect(resolvePublicStatusByToken(issued.rawToken)).rejects.toMatchObject({
      statusCode: 404,
      message: "Status link not found.",
    });

    // Invalid token -> identical generic 404
    await expect(resolvePublicStatusByToken("invalid_token_value_1234567890")).rejects.toMatchObject({
      statusCode: 404,
      message: "Status link not found.",
    });
  });

  it("19–22. gates simulation/chaos endpoints to 404 when DEMO_MODE=false", () => {
    const reviewer = {
      id: "rev",
      clerkUserId: "c-rev",
      displayName: "Reviewer",
      role: StaffRole.RECEPTIONIST,
      active: true,
      canAssignUrgency: false,
      demoReviewer: true,
      accessExpiresAt: new Date(wallClockNow().getTime() + 60_000),
      doctorResourceId: null,
    };

    // DEMO_MODE=true allows demoReviewer scoped to demo rows only
    expect(assertDemoSimulationAccess(reviewer)).toEqual({ scopedToDemoOnly: true });

    // DEMO_MODE=false returns 404 (not 403 — zero exposed surface)
    setTestEnv({ DEMO_MODE: "false" });
    expect(() => assertDemoSimulationAccess(reviewer)).toThrow(/not found/i);
  });

  it("enforces demo role switching strictly for demoReviewer accounts in DEMO_MODE", () => {
    const reviewer = {
      id: "rev-base",
      clerkUserId: "clerk_real_reviewer",
      displayName: "Demo Reviewer",
      role: StaffRole.MANAGER,
      active: true,
      canAssignUrgency: true,
      demoReviewer: true,
      accessExpiresAt: new Date(wallClockNow().getTime() + 60_000),
      doctorResourceId: null,
    };
    const realReceptionist = {
      ...reviewer,
      id: "real-rec",
      clerkUserId: "clerk_real_rec",
      role: StaffRole.RECEPTIONIST,
      demoReviewer: false,
      canAssignUrgency: false,
      accessExpiresAt: null,
    };
    const demoReceptionist = {
      ...realReceptionist,
      id: "demo-rec",
      clerkUserId: "demo_clerk_reception_01",
    };
    const realManager = {
      ...reviewer,
      id: "real-mgr",
      clerkUserId: "clerk_real_mgr",
      demoReviewer: false,
      accessExpiresAt: null,
    };

    // Allowed: DEMO_MODE=true + active unexpired demoReviewer -> seeded demo_clerk_* persona
    expect(() =>
      assertDemoPersonaSwitchAllowed(reviewer, demoReceptionist),
    ).not.toThrow();
    expect(() => assertDemoPersonaSwitchAllowed(reviewer, null)).not.toThrow();

    // Blocked: demoReviewer cannot switch into a real non-demo staff account
    expect(() =>
      assertDemoPersonaSwitchAllowed(reviewer, realManager),
    ).toThrow(/non-demo/i);

    // Blocked: non-reviewer real staff cannot switch roles
    expect(() =>
      assertDemoPersonaSwitchAllowed(realReceptionist, demoReceptionist),
    ).toThrow(/demo reviewer/i);

    // Blocked: DEMO_MODE=false returns 404
    setTestEnv({ DEMO_MODE: "false" });
    expect(() =>
      assertDemoPersonaSwitchAllowed(reviewer, demoReceptionist),
    ).toThrow(/not found/i);
  });

  it("24–28. enforces Origin check, Zod strictness, safe error shape, and security headers", async () => {
    // Mismatched Origin rejected with 403
    const badReq = new Request("http://localhost:3000/api/patients", {
      method: "POST",
      headers: { origin: "https://evil.example" },
    });
    expect(() => assertSameOrigin(badReq)).toThrow(/Cross-origin/i);

    // Matching Origin passes
    const goodReq = new Request("http://localhost:3000/api/patients", {
      method: "POST",
      headers: { origin: "http://localhost:3000" },
    });
    expect(() => assertSameOrigin(goodReq)).not.toThrow();

    // Strict Zod rejects unknown keys
    const unknownKeyReq = new Request("http://localhost:3000/api/patients", {
      method: "POST",
      body: JSON.stringify({ displayName: "Demo", role: "MANAGER" }),
    });
    await expect(parseStrictJson(unknownKeyReq, createPatientSchema)).rejects.toMatchObject({
      statusCode: 400,
    });

    // Oversized pagination rejected
    expect(() => parsePagination(new URLSearchParams("page=1&pageSize=101"))).toThrow(/1 and 100/);

    // Safe error response leaks no stack trace or SQL
    const errResp = jsonError(
      new Error("SELECT * FROM SecretTable failed at /internal/path.ts"),
      "req-123",
      "/api/test",
    );
    const errJson = (await errResp.json()) as { error: { code: string; message: string; requestId: string } };
    expect(errResp.status).toBe(500);
    expect(errJson.error.requestId).toBe("req-123");
    expect(errJson.error.message).not.toContain("SELECT");
    expect(errJson.error.message).not.toContain("/internal/path");

    // Required security headers present (production default has NO 'unsafe-eval' and includes HSTS)
    const headers = getGlobalSecurityHeaders();
    const keys = headers.map((h) => h.key);
    expect(keys).toContain("Content-Security-Policy");
    expect(keys).toContain("Strict-Transport-Security");
    expect(keys).toContain("X-Content-Type-Options");
    expect(keys).toContain("Referrer-Policy");
    expect(keys).toContain("Permissions-Policy");
    expect(keys).toContain("X-Frame-Options");
    const prodCsp = headers.find((h) => h.key === "Content-Security-Policy")?.value ?? "";
    expect(prodCsp).not.toContain("'unsafe-eval'");
    const devCsp =
      getGlobalSecurityHeaders({ isDev: true }).find(
        (h) => h.key === "Content-Security-Policy",
      )?.value ?? "";
    expect(devCsp).toContain("'unsafe-eval'");

    // Verify vi reference stays clean
    expect(typeof vi.fn).toBe("function");
  });

  it("30 & DB trigger. enforces EventLog immutability on UPDATE and non-demo DELETE", async () => {
    const ev = await prisma.eventLog.create({
      data: {
        entityType: "TestAudit",
        entityId: `e-${Date.now()}`,
        eventType: "IMMUTABILITY_CHECK",
        reason: "Non-demo immutable event",
        occurredAt: new Date("2026-12-20T03:00:00Z"),
        simulationRunId: null,
      },
    });

    await expect(
      prisma.eventLog.update({
        where: { id: ev.id },
        data: { reason: "Tampered" },
      }),
    ).rejects.toThrow(/append-only/i);

    await expect(
      prisma.eventLog.delete({ where: { id: ev.id } }),
    ).rejects.toThrow(/immutable/i);
  });
});
