import { describe, expect, it } from "vitest";
import { parseTrustedInviteMetadata } from "@/lib/auth/provisioning";

describe("src/lib/auth/provisioning.ts", () => {
  const now = new Date("2026-12-20T06:00:00Z");

  it("rejects empty or uninvited public signups with null (triggers 403)", () => {
    expect(parseTrustedInviteMetadata({}, 14, now)).toBeNull();
    expect(parseTrustedInviteMetadata(null, 14, now)).toBeNull();
    expect(parseTrustedInviteMetadata({ role: "SUPERADMIN" }, 14, now)).toBeNull();
  });

  it("auto-provisions trusted demoReviewer MANAGER with 14-day wall-clock expiry", () => {
    const plan = parseTrustedInviteMetadata(
      { role: "MANAGER", demoReviewer: true, canAssignUrgency: true },
      14,
      now,
    );
    expect(plan).not.toBeNull();
    expect(plan?.role).toBe("MANAGER");
    expect(plan?.demoReviewer).toBe(true);
    expect(plan?.canAssignUrgency).toBe(true);
    expect(plan?.accessExpiresAt?.toISOString()).toBe("2027-01-03T06:00:00.000Z");
  });

  it("never grants canAssignUrgency to RECEPTIONIST even if metadata sets true", () => {
    const plan = parseTrustedInviteMetadata(
      { role: "RECEPTIONIST", canAssignUrgency: true },
      14,
      now,
    );
    expect(plan?.role).toBe("RECEPTIONIST");
    expect(plan?.canAssignUrgency).toBe(false);
    expect(plan?.accessExpiresAt).toBeNull();
  });

  it("supports custom accessDays and doctorCode linking", () => {
    const plan = parseTrustedInviteMetadata(
      { role: "DOCTOR", doctorCode: "DOC-01", canAssignUrgency: true, accessDays: 7 },
      14,
      now,
    );
    expect(plan?.doctorCode).toBe("DOC-01");
    expect(plan?.accessExpiresAt?.toISOString()).toBe("2026-12-27T06:00:00.000Z");
  });
});
