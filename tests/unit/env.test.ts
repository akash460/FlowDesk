import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";

const VALID_DEV_ENV: Record<string, string> = {
  NODE_ENV: "development",
  DATABASE_URL: "postgresql://EXAMPLE_USER:EXAMPLE_PASSWORD@localhost:5432/flowdesk_dev",
  DIRECT_URL: "postgresql://EXAMPLE_USER:EXAMPLE_PASSWORD@localhost:5432/flowdesk_dev",
  APP_URL: "http://localhost:3000",
  NEXT_PUBLIC_APP_URL: "http://localhost:3000",
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "EXAMPLE_CLERK_PUBLISHABLE_KEY",
  CLERK_SECRET_KEY: "FAKE_CLERK_SECRET_KEY",
  DEV_AUTH_STUB: "false",
  DEMO_MODE: "true",
  PUBLIC_TOKEN_PEPPER: "FAKE_TEST_PEPPER_AT_LEAST_32_CHARS_LONG_OK",
};

describe("src/lib/env.ts", () => {
  it("parses valid development environment", () => {
    const env = parseEnv(VALID_DEV_ENV);
    expect(env.DEMO_MODE).toBe(true);
    expect(env.DEV_AUTH_STUB).toBe(false);
    expect(env.RATE_LIMIT_MAX_PER_IP).toBe(30);
    expect(env.PUBLIC_TOKEN_TTL_HOURS).toBe(24);
  });

  it("fails fast naming missing vars without leaking values", () => {
    const bad = { ...VALID_DEV_ENV };
    delete bad.DATABASE_URL;
    bad.PUBLIC_TOKEN_PEPPER = "short-secret-value-never-leak";
    let message = "";
    try {
      parseEnv(bad);
    } catch (err) {
      message = err instanceof Error ? err.message : "";
    }
    expect(message).toContain("DATABASE_URL");
    expect(message).toContain("PUBLIC_TOKEN_PEPPER");
    expect(message).not.toContain("short-secret-value-never-leak");
  });

  it("rejects DEV_AUTH_STUB=true outside development", () => {
    expect(() =>
      parseEnv({
        ...VALID_DEV_ENV,
        NODE_ENV: "production",
        DEV_AUTH_STUB: "true",
        CLERK_SECRET_KEY: "real_configured_clerk_key_value_not_placeholder",
        NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_configured_value_not_placeholder",
        PUBLIC_TOKEN_PEPPER: "a_long_non_placeholder_pepper_value_32_plus_chars",
        DATABASE_URL: "postgresql://app:realpw@localhost:5432/flowdesk_prod",
        DIRECT_URL: "postgresql://app:realpw@localhost:5432/flowdesk_prod",
      }),
    ).toThrow(/DEV_AUTH_STUB/);

    expect(() =>
      parseEnv({
        ...VALID_DEV_ENV,
        NODE_ENV: "test",
        DEV_AUTH_STUB: "true",
      }),
    ).toThrow(/DEV_AUTH_STUB/);
  });

  it("rejects placeholder secret values in production", () => {
    expect(() =>
      parseEnv({
        ...VALID_DEV_ENV,
        NODE_ENV: "production",
        DEV_AUTH_STUB: "false",
      }),
    ).toThrow(/placeholder/i);
  });
});
