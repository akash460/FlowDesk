import { z } from "zod";

const booleanString = z
  .enum(["true", "false"])
  .transform((val) => val === "true");

const rawEnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DIRECT_URL: z.string().min(1, "DIRECT_URL is required"),
  APP_URL: z.string().url("APP_URL must be a valid URL"),
  NEXT_PUBLIC_APP_URL: z.string().url("NEXT_PUBLIC_APP_URL must be a valid URL"),
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z
    .string()
    .min(1, "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY is required"),
  CLERK_SECRET_KEY: z.string().min(1, "CLERK_SECRET_KEY is required"),
  DEV_AUTH_STUB: booleanString.default("false"),
  DEMO_MODE: booleanString.default("false"),
  PUBLIC_TOKEN_PEPPER: z
    .string()
    .min(32, "PUBLIC_TOKEN_PEPPER must be at least 32 characters"),
  PUBLIC_TOKEN_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  REVIEWER_ACCESS_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(14),
  RATE_LIMIT_WINDOW_SECONDS: z.coerce
    .number()
    .int()
    .min(10)
    .max(3600)
    .default(60),
  RATE_LIMIT_MAX_PER_IP: z.coerce.number().int().min(1).max(1000).default(30),
  RATE_LIMIT_MAX_PER_TOKEN: z.coerce.number().int().min(1).max(1000).default(30),
  OPERATIONAL_TIMEZONE: z.string().min(1).default("Asia/Kolkata"),
  ALLOW_SEED: booleanString.default("false"),
  SEED_ENVIRONMENT_MARKER: z.string().min(1).default("development"),
});

export type AppEnv = z.infer<typeof rawEnvSchema>;

export function parseEnv(
  source: Record<string, string | undefined>,
): AppEnv {
  const result = rawEnvSchema.safeParse(source);
  if (!result.success) {
    // Report variable NAMES only — never print secret values.
    const invalidNames = Array.from(
      new Set(
        result.error.issues.map((issue) =>
          issue.path.length > 0 ? issue.path.join(".") : "UNKNOWN",
        ),
      ),
    );
    throw new Error(
      `Invalid or missing environment variables: ${invalidNames.join(", ")}`,
    );
  }

  const parsed = result.data;

  // Hard security invariant: DEV_AUTH_STUB is strictly forbidden outside development.
  if (parsed.DEV_AUTH_STUB && parsed.NODE_ENV !== "development") {
    throw new Error(
      "Invalid environment configuration: DEV_AUTH_STUB cannot be enabled outside development",
    );
  }

  // Production builds must never use placeholder fake secrets.
  if (parsed.NODE_ENV === "production") {
    const placeholderVars: string[] = [];
    if (parsed.CLERK_SECRET_KEY.startsWith("FAKE_")) {
      placeholderVars.push("CLERK_SECRET_KEY");
    }
    if (parsed.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY.startsWith("EXAMPLE_")) {
      placeholderVars.push("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY");
    }
    if (parsed.PUBLIC_TOKEN_PEPPER.startsWith("FAKE_")) {
      placeholderVars.push("PUBLIC_TOKEN_PEPPER");
    }
    if (parsed.DATABASE_URL.includes("EXAMPLE_PASSWORD")) {
      placeholderVars.push("DATABASE_URL");
    }
    if (placeholderVars.length > 0) {
      throw new Error(
        `Invalid production environment variables (placeholder values detected): ${placeholderVars.join(", ")}`,
      );
    }
  }

  return parsed;
}

let cachedEnv: AppEnv | null = null;

/**
 * Validated runtime environment accessor.
 * This file is the sole authorized reader of process.env under src/.
 */
export function getEnv(): AppEnv {
  if (cachedEnv === null) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCacheForTests(): void {
  cachedEnv = null;
}

export function isDemoModeEnabled(): boolean {
  return getEnv().DEMO_MODE;
}

export function isDevAuthStubEnabled(): boolean {
  const env = getEnv();
  return env.NODE_ENV === "development" && env.DEV_AUTH_STUB;
}

export function isDevelopmentEnv(): boolean {
  return process.env.NODE_ENV === "development";
}
