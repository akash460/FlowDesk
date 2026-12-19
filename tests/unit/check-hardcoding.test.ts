import { describe, expect, it } from "vitest";
import { scanFileContent } from "../../scripts/check-hardcoding";

describe("scripts/check-hardcoding", () => {
  it("flags process.env outside allowlisted files", () => {
    const bad = scanFileContent("src/server/example.ts", "const x = process.env.DEMO_MODE;");
    expect(bad.violations.some((v) => v.rule === "PROCESS_ENV_OUTSIDE_ALLOWLIST")).toBe(true);

    const good = scanFileContent("src/lib/env.ts", "const x = process.env.DEMO_MODE;");
    expect(good.violations).toHaveLength(0);
  });

  it("flags impure APIs inside src/lib/engine", () => {
    const samples = [
      "const t = Date.now();",
      "const d = new Date();",
      "const r = Math.random();",
      "const e = process.env.APP_URL;",
      "const w = wallClockNow();",
      "import { PrismaClient } from '@prisma/client';",
      "import React from 'react';",
    ];
    for (const sample of samples) {
      const result = scanFileContent("src/lib/engine/sample.ts", sample);
      expect(result.violations.some((v) => v.rule === "ENGINE_IMPURE_API")).toBe(true);
    }

    const clean = scanFileContent(
      "src/lib/engine/sample.ts",
      "export function addMinutes(ms: number, mins: number): number { return ms + mins * 60000; }",
    );
    expect(clean.violations).toHaveLength(0);
  });

  it("flags URL literals outside headers allowlist while allowing SVG namespaces", () => {
    const bad = scanFileContent("src/app/page.tsx", 'const link = "https://example.com/api";');
    expect(bad.violations.some((v) => v.rule === "URL_LITERAL_IN_SRC")).toBe(true);

    const allowedSvg = scanFileContent(
      "src/components/icon.tsx",
      '<svg xmlns="http://www.w3.org/2000/svg" />',
    );
    expect(allowedSvg.violations).toHaveLength(0);

    const allowedHeaders = scanFileContent(
      "src/lib/security/headers.ts",
      'const origin = "https://clerk.com";',
    );
    expect(allowedHeaders.violations).toHaveLength(0);
  });

  it("flags realistic secret patterns everywhere while allowing FAKE_/EXAMPLE_ placeholders", () => {
    const fakeUrl =
      'DATABASE_URL="postgresql://EXAMPLE_USER:EXAMPLE_PASSWORD@localhost:5432/flowdesk"';
    expect(scanFileContent(".env.example", fakeUrl).violations).toHaveLength(0);

    const badUrl =
      'DATABASE_URL="postgresql://admin:supersecretpw@db.prod-host.example:5432/app"';
    expect(
      scanFileContent("docs/notes.md", badUrl).violations.some(
        (v) => v.rule === "SECRET_PATTERN",
      ),
    ).toBe(true);

    const badKey = `const key = "${"sk_" + "live_"}1234567890abcdefghijklmnop";`;
    expect(
      scanFileContent("src/lib/demo.ts", badKey).violations.some(
        (v) => v.rule === "SECRET_PATTERN",
      ),
    ).toBe(true);

    const fakeKey = 'CLERK_SECRET_KEY="FAKE_CLERK_SECRET_KEY"';
    expect(scanFileContent(".env.example", fakeKey).violations).toHaveLength(0);
  });

  it("flags console.log and TODO/FIXME/debugger in src/", () => {
    expect(
      scanFileContent("src/app/test.ts", "console.log('hi');").violations.some(
        (v) => v.rule === "CONSOLE_LOG_IN_SRC",
      ),
    ).toBe(true);

    expect(
      scanFileContent("src/app/test.ts", "// TODO: clean later").violations.some(
        (v) => v.rule === "TODO_OR_DEBUGGER",
      ),
    ).toBe(true);

    expect(
      scanFileContent("src/app/test.ts", "debugger;").violations.some(
        (v) => v.rule === "TODO_OR_DEBUGGER",
      ),
    ).toBe(true);
  });

  it("records inline hardcode-ok suppressions honestly", () => {
    const res = scanFileContent(
      "src/app/test.ts",
      'const u = "https://docs.example.org"; // hardcode-ok: external link fixture',
    );
    expect(res.violations).toHaveLength(0);
    expect(res.suppressions).toHaveLength(1);
    expect(res.suppressions[0]?.reason).toBe("external link fixture");
  });
});
