/**
 * Dedicated security-header and CSP host allowlist module.
 * All external host references permitted by the Content Security Policy live here
 * rather than scattered across application code.
 */

const CLERK_CSP_ORIGINS = [
  "https://*.clerk.accounts.dev",
  "https://*.clerk.com",
  "https://clerk.com",
  "https://img.clerk.com",
] as const;

export function buildContentSecurityPolicy(): string {
  const clerkSources = CLERK_CSP_ORIGINS.join(" ");
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' ${clerkSources}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${clerkSources}`,
    "font-src 'self' data:",
    `connect-src 'self' ${clerkSources}`,
    "worker-src 'self' blob:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ];
  return directives.join("; ");
}

export interface SecurityHeaderEntry {
  key: string;
  value: string;
}

export function getGlobalSecurityHeaders(): SecurityHeaderEntry[] {
  return [
    { key: "Content-Security-Policy", value: buildContentSecurityPolicy() },
    {
      key: "Strict-Transport-Security",
      value: "max-age=63072000; includeSubDomains",
    },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=()",
    },
    { key: "X-Frame-Options", value: "DENY" },
  ];
}

export function getPublicStatusResponseHeaders(): Record<string, string> {
  return {
    "Cache-Control": "no-store, max-age=0",
    "X-Robots-Tag": "noindex, nofollow",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  };
}
