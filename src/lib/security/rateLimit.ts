import { getDb } from "@/lib/db";
import { wallClockNow } from "@/lib/clock";
import { ApiError } from "./http";

export interface RateLimitCheckResult {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
}

/**
 * Database-backed fixed-window rate limiter keyed by wall-clock time (PRD 17.4).
 * Consistent across serverless instances; immune to simulated operational clock advances.
 */
export async function checkRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowSeconds: number,
  nowWallClock: Date = wallClockNow(),
): Promise<RateLimitCheckResult> {
  const db = getDb();
  const windowMs = windowSeconds * 1000;
  const windowStartMs = Math.floor(nowWallClock.getTime() / windowMs) * windowMs;
  const windowStart = new Date(windowStartMs);
  const resetAt = new Date(windowStartMs + windowMs);

  const result = await db.$transaction(async (tx) => {
    const existing = await tx.rateLimitBucket.findUnique({
      where: { bucketKey },
    });

    if (!existing || existing.windowStart.getTime() !== windowStartMs) {
      return tx.rateLimitBucket.upsert({
        where: { bucketKey },
        update: {
          windowStart,
          count: 1,
        },
        create: {
          bucketKey,
          windowStart,
          count: 1,
        },
      });
    }

    return tx.rateLimitBucket.update({
      where: { bucketKey },
      data: {
        count: { increment: 1 },
      },
    });
  });

  const allowed = result.count <= maxRequests;
  return {
    allowed,
    remaining: Math.max(0, maxRequests - result.count),
    resetAt,
  };
}

export async function enforceRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowSeconds: number,
): Promise<void> {
  const res = await checkRateLimit(bucketKey, maxRequests, windowSeconds);
  if (!res.allowed) {
    throw new ApiError(
      429,
      "RATE_LIMITED",
      "Too many requests. Please wait before trying again.",
    );
  }
}
