import fs from "node:fs";
import path from "node:path";

export type HardcodeRuleId =
  | "PROCESS_ENV_OUTSIDE_ALLOWLIST"
  | "ENGINE_IMPURE_API"
  | "URL_LITERAL_IN_SRC"
  | "CONSOLE_LOG_IN_SRC"
  | "SECRET_PATTERN"
  | "TODO_OR_DEBUGGER";

export interface HardcodeViolation {
  file: string;
  line: number;
  rule: HardcodeRuleId;
  message: string;
  snippet: string;
}

export interface HardcodeSuppression {
  file: string;
  line: number;
  reason: string;
}

export interface HardcodeScanResult {
  violations: HardcodeViolation[];
  suppressions: HardcodeSuppression[];
}

const SUPPRESSION_PATTERN = /\/\/\s*hardcode-ok:\s*(.+)$/;

const ALLOWED_PROCESS_ENV_FILES = new Set([
  "src/lib/env.ts",
  "prisma/seed.ts",
]);

const ALLOWED_URL_FILES = new Set([
  "src/lib/security/headers.ts",
]);

const SECRET_REGEXES: Array<{ label: string; regex: RegExp }> = [
  { label: "Live/Test secret key", regex: /\b(?:sk_live|sk_test|pk_live)_[A-Za-z0-9]{16,}\b/ },
  { label: "Private key header", regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { label: "Credentialed Postgres URL", regex: /postgres(?:ql)?:\/\/(?!EXAMPLE_USER:EXAMPLE_PASSWORD)[^:\s/"']+:[^@\s/"']+@(?!localhost|127\.0\.0\.1)[^\s/"']+/ },
  { label: "Bearer token literal", regex: /Bearer\s+[A-Za-z0-9._\-]{24,}/ },
];

const URL_LITERAL_REGEX = /https?:\/\/[^\s"'`)>]+/g;
const SVG_OR_XML_NS = /^https?:\/\/(?:www\.)?w3\.org\//;
const ENGINE_IMPURE_REGEXES: Array<{ label: string; regex: RegExp }> = [
  { label: "Date.now()", regex: /\bDate\.now\s*\(/ },
  { label: "new Date()", regex: /\bnew\s+Date\s*\(/ },
  { label: "process.env", regex: /\bprocess\.env\b/ },
  { label: "wallClockNow()", regex: /\bwallClockNow\s*\(/ },
  { label: "Math.random()", regex: /\bMath\.random\s*\(/ },
  { label: "Prisma import", regex: /from\s+["']@prisma\/client["']|from\s+["']@\/lib\/db/ },
  { label: "React/Next/Clerk import", regex: /from\s+["'](?:react|next|@clerk\/)/ },
];

function isTestFile(relPath: string): boolean {
  return (
    relPath.startsWith("tests/") ||
    /\.test\.tsx?$/.test(relPath) ||
    /\.spec\.tsx?$/.test(relPath)
  );
}

function isBinaryOrIgnored(relPath: string): boolean {
  return (
    relPath.startsWith("node_modules/") ||
    relPath.startsWith(".next/") ||
    relPath.startsWith(".git/") ||
    relPath.endsWith(".pdf") ||
    relPath.endsWith(".png") ||
    relPath.endsWith(".jpg") ||
    relPath.endsWith(".ico") ||
    relPath.endsWith(".lock") ||
    relPath === "package-lock.json"
  );
}

export function scanFileContent(
  relPath: string,
  content: string,
): HardcodeScanResult {
  const normalized = relPath.split(path.sep).join("/");
  const violations: HardcodeViolation[] = [];
  const suppressions: HardcodeSuppression[] = [];
  const lines = content.split(/\r?\n/);

  const isSrc = normalized.startsWith("src/") && !isTestFile(normalized);
  const isEngine = normalized.startsWith("src/lib/engine/") && !isTestFile(normalized);
  const isDocOrExample =
    normalized.endsWith(".md") ||
    normalized === ".env.example" ||
    normalized === ".gitleaks.toml";

  for (let idx = 0; idx < lines.length; idx += 1) {
    const lineText = lines[idx] ?? "";
    const lineNumber = idx + 1;
    if (!isDocOrExample) {
      const suppressionMatch = lineText.match(SUPPRESSION_PATTERN);
      if (suppressionMatch) {
        suppressions.push({
          file: normalized,
          line: lineNumber,
          reason: suppressionMatch[1]?.trim() ?? "",
        });
        continue;
      }
    }

    // Secret scan runs everywhere (including tests & docs)
    for (const secretRule of SECRET_REGEXES) {
      if (secretRule.regex.test(lineText)) {
        // Ignore intentionally safe FAKE_/EXAMPLE_ placeholders
        if (lineText.includes("FAKE_") || lineText.includes("EXAMPLE_")) {
          continue;
        }
        violations.push({
          file: normalized,
          line: lineNumber,
          rule: "SECRET_PATTERN",
          message: `Potential hardcoded secret detected (${secretRule.label})`,
          snippet: "[REDACTED LINE]",
        });
      }
    }

    if (isDocOrExample || !isSrc) {
      continue;
    }

    // process.env check in src/**
    if (
      /\bprocess\.env\b/.test(lineText) &&
      !ALLOWED_PROCESS_ENV_FILES.has(normalized)
    ) {
      violations.push({
        file: normalized,
        line: lineNumber,
        rule: "PROCESS_ENV_OUTSIDE_ALLOWLIST",
        message: "Use src/lib/env.ts instead of reading process.env directly",
        snippet: lineText.trim().slice(0, 120),
      });
    }

    // Pure engine rules
    if (isEngine) {
      for (const engineRule of ENGINE_IMPURE_REGEXES) {
        if (engineRule.regex.test(lineText)) {
          violations.push({
            file: normalized,
            line: lineNumber,
            rule: "ENGINE_IMPURE_API",
            message: `Pure engine must not reference ${engineRule.label}`,
            snippet: lineText.trim().slice(0, 120),
          });
        }
      }
    }

    // URL literal check in src/**
    if (!ALLOWED_URL_FILES.has(normalized)) {
      const urls = lineText.match(URL_LITERAL_REGEX) ?? [];
      for (const url of urls) {
        if (SVG_OR_XML_NS.test(url)) continue;
        violations.push({
          file: normalized,
          line: lineNumber,
          rule: "URL_LITERAL_IN_SRC",
          message: "URL literal found in src/; move app URLs to APP_URL or CSP hosts to headers.ts",
          snippet: lineText.trim().slice(0, 120),
        });
      }
    }

    // console.log check in src/**
    if (/\bconsole\.(?:log|debug|info|warn|error)\s*\(/.test(lineText)) {
      violations.push({
        file: normalized,
        line: lineNumber,
        rule: "CONSOLE_LOG_IN_SRC",
        message: "Use src/lib/logger.ts instead of console.* in application source",
        snippet: lineText.trim().slice(0, 120),
      });
    }

    // TODO/FIXME/debugger check in src/**
    if (/\b(?:TODO|FIXME)\b/.test(lineText) || /\bdebugger\s*;?/.test(lineText)) {
      violations.push({
        file: normalized,
        line: lineNumber,
        rule: "TODO_OR_DEBUGGER",
        message: "Remove TODO/FIXME/debugger markers from committed application source",
        snippet: lineText.trim().slice(0, 120),
      });
    }
  }

  return { violations, suppressions };
}

function walkFiles(dir: string, rootDir: string, collected: string[] = []): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relPath = path.relative(rootDir, fullPath).split(path.sep).join("/");
    if (isBinaryOrIgnored(relPath)) continue;
    if (entry.isDirectory()) {
      walkFiles(fullPath, rootDir, collected);
    } else if (entry.isFile()) {
      collected.push(fullPath);
    }
  }
  return collected;
}

export function scanRepository(rootDir: string): HardcodeScanResult {
  const files = walkFiles(rootDir, rootDir);
  const violations: HardcodeViolation[] = [];
  const suppressions: HardcodeSuppression[] = [];

  for (const filePath of files) {
    const relPath = path.relative(rootDir, filePath).split(path.sep).join("/");
    if (relPath === "scripts/check-hardcoding.ts" || relPath === "tests/unit/check-hardcoding.test.ts") {
      continue;
    }
    const content = fs.readFileSync(filePath, "utf8");
    const result = scanFileContent(relPath, content);
    violations.push(...result.violations);
    suppressions.push(...result.suppressions);
  }

  return { violations, suppressions };
}

if (require.main === module) {
  const rootDir = process.cwd();
  const { violations, suppressions } = scanRepository(rootDir);

  process.stdout.write(`Hardcode scan suppressions: ${suppressions.length}\n`);
  for (const sup of suppressions) {
    process.stdout.write(`  - ${sup.file}:${sup.line} (${sup.reason})\n`);
  }

  if (violations.length > 0) {
    process.stderr.write(`Hardcode scan failed with ${violations.length} violation(s):\n`);
    for (const v of violations) {
      process.stderr.write(`  [${v.rule}] ${v.file}:${v.line} — ${v.message}\n    ${v.snippet}\n`);
    }
    process.exit(1);
  }
  process.stdout.write("Hardcode scan passed: 0 violations.\n");
}
