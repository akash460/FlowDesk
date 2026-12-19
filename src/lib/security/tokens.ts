import crypto from "node:crypto";
import { getEnv } from "@/lib/env";

/**
 * Generates a cryptographically strong opaque token (32 bytes, base64url).
 * Raw token is returned ONCE to the staff user / patient URL and never stored in DB.
 */
export function generatePublicToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

/**
 * Computes HMAC-SHA256 hex digest using the server pepper.
 */
export function hashPublicToken(rawToken: string): string {
  const env = getEnv();
  return crypto
    .createHmac("sha256", env.PUBLIC_TOKEN_PEPPER)
    .update(rawToken)
    .digest("hex");
}

/**
 * Constant-time comparison for token hashes to prevent timing side-channels.
 */
export function timingSafeHashEquals(hashA: string, hashB: string): boolean {
  const bufA = Buffer.from(hashA, "utf8");
  const bufB = Buffer.from(hashB, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
