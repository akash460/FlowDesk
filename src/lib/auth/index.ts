import { cookies } from "next/headers";
import { auth, clerkClient } from "@clerk/nextjs/server";
import type { StaffRole, StaffUser } from "@prisma/client";
import { wallClockNow } from "@/lib/clock";
import { getDb } from "@/lib/db";
import { getEnv, isDemoModeEnabled, isDevAuthStubEnabled } from "@/lib/env";
import { ApiError } from "@/lib/security/http";
import { parseTrustedInviteMetadata } from "./provisioning";

export const DEV_AUTH_COOKIE_NAME = "flowdesk_dev_staff_id";
export const DEMO_PERSONA_COOKIE_NAME = "flowdesk_demo_persona";
export const DEMO_PERSONA_PREFIX = "demo_clerk_";

export interface AuthenticatedStaff {
  id: string;
  clerkUserId: string;
  displayName: string;
  role: StaffRole;
  active: boolean;
  canAssignUrgency: boolean;
  demoReviewer: boolean;
  accessExpiresAt: Date | null;
  doctorResourceId: string | null;
}

function toAuthenticatedStaff(user: StaffUser): AuthenticatedStaff {
  return {
    id: user.id,
    clerkUserId: user.clerkUserId,
    displayName: user.displayName,
    role: user.role,
    active: user.active,
    canAssignUrgency: user.canAssignUrgency,
    demoReviewer: user.demoReviewer,
    accessExpiresAt: user.accessExpiresAt,
    doctorResourceId: user.doctorResourceId,
  };
}

/**
 * Validates that the DB StaffUser row is active and its wall-clock access window has not expired.
 */
export function assertStaffRecordValid(
  user: StaffUser | null,
  nowWallClock: Date = wallClockNow(),
): AuthenticatedStaff {
  if (!user) {
    throw new ApiError(
      403,
      "STAFF_NOT_PROVISIONED",
      "Your account is not provisioned for FlowDesk staff access.",
    );
  }
  if (!user.active) {
    throw new ApiError(403, "ACCOUNT_DEACTIVATED", "Staff account is deactivated.");
  }
  if (user.accessExpiresAt && nowWallClock.getTime() >= user.accessExpiresAt.getTime()) {
    throw new ApiError(403, "ACCESS_EXPIRED", "Staff access window has expired.");
  }
  return toAuthenticatedStaff(user);
}

/**
 * Resolves the authenticated Clerk user ID (or strictly dev-only cookie ID in development).
 * Never trusts role, email, or permissions from headers, query params, or request bodies.
 */
export async function resolveClerkUserId(): Promise<string | null> {
  if (isDevAuthStubEnabled()) {
    const cookieStore = await cookies();
    const devId = cookieStore.get(DEV_AUTH_COOKIE_NAME)?.value ?? null;
    return devId;
  }

  const session = await auth();
  return session.userId ?? null;
}

async function tryAutoProvisionFromTrustedInvite(
  clerkUserId: string,
): Promise<StaffUser | null> {
  if (isDevAuthStubEnabled()) return null;

  const client = await clerkClient();
  const clerkUser = await client.users.getUser(clerkUserId);
  const env = getEnv();
  const nowWall = wallClockNow();
  const plan = parseTrustedInviteMetadata(
    clerkUser.publicMetadata,
    env.REVIEWER_ACCESS_TTL_DAYS,
    nowWall,
  );
  if (!plan) {
    return null;
  }

  const primaryEmail =
    clerkUser.emailAddresses.find(
      (e) => e.id === clerkUser.primaryEmailAddressId,
    )?.emailAddress ??
    clerkUser.emailAddresses[0]?.emailAddress ??
    `${clerkUserId}@clerk.invalid`;

  const displayName =
    [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ").trim() ||
    primaryEmail.split("@")[0] ||
    "Invited Staff";

  const db = getDb();
  let doctorResourceId: string | null = null;
  if (plan.role === "DOCTOR" && plan.doctorCode) {
    const res = await db.resource.findUnique({
      where: { code: plan.doctorCode },
      select: { id: true },
    });
    doctorResourceId = res?.id ?? null;
  }

  // Wrap in transaction with upsert so simultaneous first requests cannot conflict.
  return db.$transaction(async (tx) => {
    const existing = await tx.staffUser.findUnique({ where: { clerkUserId } });
    if (existing) return existing;

    const created = await tx.staffUser.create({
      data: {
        clerkUserId,
        displayName,
        email: primaryEmail,
        role: plan.role,
        active: true,
        canAssignUrgency: plan.canAssignUrgency,
        demoReviewer: plan.demoReviewer,
        accessExpiresAt: plan.accessExpiresAt,
        doctorResourceId,
      },
    });

    await tx.eventLog.create({
      data: {
        actorId: created.id,
        actorRole: created.role,
        entityType: "StaffUser",
        entityId: created.id,
        eventType: "STAFF_AUTO_PROVISIONED_FROM_INVITE",
        reason: "Provisioned on first sign-in from trusted Clerk publicMetadata",
        metadata: {
          role: created.role,
          demoReviewer: created.demoReviewer,
          canAssignUrgency: created.canAssignUrgency,
          accessExpiresAt: created.accessExpiresAt?.toISOString() ?? null,
        },
        occurredAt: nowWall,
        simulationRunId: null,
      },
    });

    return created;
  });
}

export interface StaffWithDemoContext {
  staff: AuthenticatedStaff;
  baseStaff: AuthenticatedStaff;
  canSwitchDemoRoles: boolean;
}

/**
 * Guards demo persona switching strictly server-side:
 * - Returns 404 when DEMO_MODE=false (exposes zero switcher surface).
 * - Requires an active, unexpired base account with demoReviewer=true (real staff get 403).
 * - Allows switching ONLY to active, unexpired seeded demo_clerk_* personas (never real staff).
 */
export function assertDemoPersonaSwitchAllowed(
  baseStaff: AuthenticatedStaff,
  targetPersona: AuthenticatedStaff | null,
  nowWallClock: Date = wallClockNow(),
): void {
  if (!isDemoModeEnabled()) {
    throw new ApiError(404, "NOT_FOUND", "Not found.");
  }
  if (!baseStaff.active) {
    throw new ApiError(403, "ACCOUNT_DEACTIVATED", "Staff account is deactivated.");
  }
  if (baseStaff.accessExpiresAt && nowWallClock.getTime() >= baseStaff.accessExpiresAt.getTime()) {
    throw new ApiError(403, "ACCESS_EXPIRED", "Staff access window has expired.");
  }
  if (!baseStaff.demoReviewer) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Only authorized demo reviewer accounts may switch demo roles.",
    );
  }
  if (targetPersona === null) {
    return;
  }
  if (!targetPersona.clerkUserId.startsWith(DEMO_PERSONA_PREFIX)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Cannot switch into a non-demo staff account.",
    );
  }
  if (!targetPersona.active) {
    throw new ApiError(403, "FORBIDDEN", "Selected demo role is inactive.");
  }
  if (
    targetPersona.accessExpiresAt &&
    nowWallClock.getTime() >= targetPersona.accessExpiresAt.getTime()
  ) {
    throw new ApiError(403, "FORBIDDEN", "Selected demo role has expired.");
  }
}

export async function requireBaseStaff(): Promise<AuthenticatedStaff> {
  const clerkUserId = await resolveClerkUserId();
  if (!clerkUserId) {
    throw new ApiError(401, "UNAUTHENTICATED", "Authentication required.");
  }
  const db = getDb();
  let user = await db.staffUser.findUnique({ where: { clerkUserId } });
  if (!user && !isDevAuthStubEnabled()) {
    user = await tryAutoProvisionFromTrustedInvite(clerkUserId);
  }
  return assertStaffRecordValid(user);
}

export async function requireStaffWithDemoContext(): Promise<StaffWithDemoContext> {
  const baseStaff = await requireBaseStaff();
  const canSwitch = isDemoModeEnabled() && baseStaff.demoReviewer === true;
  if (!canSwitch) {
    return { staff: baseStaff, baseStaff, canSwitchDemoRoles: false };
  }

  const cookieStore = await cookies();
  const requestedPersonaId = cookieStore.get(DEMO_PERSONA_COOKIE_NAME)?.value ?? null;
  if (
    !requestedPersonaId ||
    requestedPersonaId === baseStaff.clerkUserId ||
    !requestedPersonaId.startsWith(DEMO_PERSONA_PREFIX)
  ) {
    return { staff: baseStaff, baseStaff, canSwitchDemoRoles: true };
  }

  const db = getDb();
  const personaRow = await db.staffUser.findUnique({
    where: { clerkUserId: requestedPersonaId },
  });
  if (!personaRow) {
    return { staff: baseStaff, baseStaff, canSwitchDemoRoles: true };
  }
  try {
    const persona = assertStaffRecordValid(personaRow);
    assertDemoPersonaSwitchAllowed(baseStaff, persona);
    return { staff: persona, baseStaff, canSwitchDemoRoles: true };
  } catch {
    // Stale or disallowed cookie falls back safely to the real reviewer identity.
    return { staff: baseStaff, baseStaff, canSwitchDemoRoles: true };
  }
}

export async function requireStaff(): Promise<AuthenticatedStaff> {
  const ctx = await requireStaffWithDemoContext();
  return ctx.staff;
}

export async function getOptionalStaff(): Promise<AuthenticatedStaff | null> {
  try {
    return await requireStaff();
  } catch {
    return null;
  }
}

export function checkRoleAllowed(
  staff: AuthenticatedStaff,
  allowedRoles: ReadonlyArray<StaffRole>,
): boolean {
  if (allowedRoles.includes(staff.role)) return true;
  // Restricted demoReviewer view when DEMO_MODE=true grants demo screen visibility, not privilege bypass.
  if (isDemoModeEnabled() && staff.demoReviewer) {
    return false;
  }
  return false;
}

export async function requireRole(
  allowedRoles: ReadonlyArray<StaffRole>,
): Promise<AuthenticatedStaff> {
  const staff = await requireStaff();
  if (!allowedRoles.includes(staff.role)) {
    throw new ApiError(403, "FORBIDDEN", "Insufficient role permissions for this action.");
  }
  return staff;
}

/**
 * Explicit urgency permission check (PRD 4.4 & 6.4):
 * - Honored ONLY for DOCTOR or MANAGER roles.
 * - RECEPTIONIST is ALWAYS rejected even if a malformed record has canAssignUrgency=true.
 * - Active and wall-clock accessExpiresAt are enforced on every call.
 */
export function hasUrgencyPermission(staff: AuthenticatedStaff): boolean {
  if (!staff.active) return false;
  if (staff.accessExpiresAt && wallClockNow().getTime() >= staff.accessExpiresAt.getTime()) {
    return false;
  }
  if (staff.role !== "DOCTOR" && staff.role !== "MANAGER") {
    return false;
  }
  return staff.canAssignUrgency === true;
}

export async function requireUrgencyPermission(): Promise<AuthenticatedStaff> {
  const staff = await requireStaff();
  if (!hasUrgencyPermission(staff)) {
    throw new ApiError(
      403,
      "URGENCY_FORBIDDEN",
      "Explicit clinical urgency permission is required (DOCTOR or MANAGER with canAssignUrgency=true).",
    );
  }
  return staff;
}

/**
 * Demo & Chaos Panel guard (PRD 4.4 & 17.5):
 * - Returns 404 when DEMO_MODE=false (exposes zero simulation surface).
 * - When DEMO_MODE=true, allows MANAGER or active unexpired demoReviewer (restricted to demo-tagged rows).
 */
export function assertDemoSimulationAccess(staff: AuthenticatedStaff): {
  scopedToDemoOnly: boolean;
} {
  if (!isDemoModeEnabled()) {
    throw new ApiError(404, "NOT_FOUND", "Resource not found.");
  }
  if (staff.role === "MANAGER") {
    return { scopedToDemoOnly: staff.demoReviewer };
  }
  if (staff.demoReviewer) {
    return { scopedToDemoOnly: true };
  }
  throw new ApiError(
    403,
    "FORBIDDEN",
    "Only Managers or authorized demo reviewers may access simulation controls.",
  );
}

export async function requireDemoReviewerOrManager(): Promise<{
  staff: AuthenticatedStaff;
  scopedToDemoOnly: boolean;
}> {
  if (!isDemoModeEnabled()) {
    throw new ApiError(404, "NOT_FOUND", "Resource not found.");
  }
  const staff = await requireStaff();
  const scope = assertDemoSimulationAccess(staff);
  return { staff, ...scope };
}

/**
 * Object-level check: a DOCTOR may inspect or act ONLY on their own assigned resource.
 */
export function assertDoctorResourceScope(
  staff: AuthenticatedStaff,
  targetResourceId: string,
): void {
  if (staff.role === "DOCTOR" && staff.doctorResourceId !== targetResourceId) {
    throw new ApiError(
      403,
      "FORBIDDEN_RESOURCE_SCOPE",
      "Doctors may view or act only on their own assigned consultation queue.",
    );
  }
}

/**
 * Allows Manager OR a demoReviewer (when DEMO_MODE=true) to read designated demo dashboards.
 */
export async function requireStaffOrDemoReviewer(
  allowedRoles: ReadonlyArray<StaffRole>,
): Promise<{ staff: AuthenticatedStaff; demoScopeOnly: boolean }> {
  const staff = await requireStaff();
  if (allowedRoles.includes(staff.role)) {
    return {
      staff,
      demoScopeOnly: isDemoModeEnabled() && staff.demoReviewer,
    };
  }
  if (isDemoModeEnabled() && staff.demoReviewer) {
    return { staff, demoScopeOnly: true };
  }
  throw new ApiError(403, "FORBIDDEN", "Insufficient role permissions for this action.");
}
