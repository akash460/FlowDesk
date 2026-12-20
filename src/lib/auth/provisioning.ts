import { z } from "zod";
import type { StaffRole } from "@prisma/client";

const trustedMetadataSchema = z.object({
  role: z.enum(["RECEPTIONIST", "DOCTOR", "MANAGER"]),
  demoReviewer: z.boolean().optional(),
  canAssignUrgency: z.boolean().optional(),
  doctorCode: z.string().trim().min(1).max(32).optional(),
  accessDays: z.number().int().min(1).max(90).optional(),
});

export interface TrustedProvisionPlan {
  role: StaffRole;
  demoReviewer: boolean;
  canAssignUrgency: boolean;
  doctorCode: string | null;
  accessExpiresAt: Date | null;
}

/**
 * Validates Clerk `publicMetadata` (writable ONLY by admins via Clerk Dashboard or Backend API).
 * Returns null if the user has no trusted staff role (e.g., an uninvited public signup -> 403).
 * Receptionists can NEVER receive `canAssignUrgency=true` even if metadata is malformed.
 */
export function parseTrustedInviteMetadata(
  publicMetadata: unknown,
  defaultReviewerDays: number,
  nowWallClock: Date,
): TrustedProvisionPlan | null {
  const parsed = trustedMetadataSchema.safeParse(publicMetadata);
  if (!parsed.success) {
    return null;
  }

  const data = parsed.data;
  const demoReviewer = data.demoReviewer === true;
  const canAssignUrgency =
    data.role === "RECEPTIONIST" ? false : data.canAssignUrgency === true;

  const days = data.accessDays ?? (demoReviewer ? defaultReviewerDays : null);
  const accessExpiresAt =
    days !== null
      ? new Date(nowWallClock.getTime() + days * 24 * 60 * 60 * 1000)
      : null;

  return {
    role: data.role,
    demoReviewer,
    canAssignUrgency,
    doctorCode: data.doctorCode ?? null,
    accessExpiresAt,
  };
}
