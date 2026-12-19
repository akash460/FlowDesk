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

export function buildContentSecurityPolicy(options?: { isDev?: boolean }): string {
  const clerkSources = CLERK_CSP_ORIGINS.join(" ");
  // Next.js dev mode (webpack Fast Refresh/HMR) requires 'unsafe-eval' solely in development.
  // Production builds remain strict with NO 'unsafe-eval'.
  const scriptSrc = options?.isDev
    ? `script-src 'self' 'unsafe-inline' 'unsafe-eval' ${clerkSources}`
    : `script-src 'self' 'unsafe-inline' ${clerkSources}`;
  const directives = [
    "default-src 'self'",
    scriptSrc,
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

export function getGlobalSecurityHeaders(options?: {
  isDev?: boolean;
}): SecurityHeaderEntry[] {
  const headers: SecurityHeaderEntry[] = [
    {
      key: "Content-Security-Policy",
      value: buildContentSecurityPolicy(options),
    },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=()",
    },
    { key: "X-Frame-Options", value: "DENY" },
  ];

  // Emit HSTS only outside local HTTP development so localhost isn't forced to HTTPS.
  if (!options?.isDev) {
    headers.splice(1, 0, {
      key: "Strict-Transport-Security",
      value: "max-age=63072000; includeSubDomains",
    });
  }

  return headers;
}

export function getPublicStatusResponseHeaders(): Record<string, string> {
  return {
    "Cache-Control": "no-store, max-age=0",
    "X-Robots-Tag": "noindex, nofollow",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  };
}
