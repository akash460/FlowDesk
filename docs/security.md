# FlowDesk — Security Architecture & Honest Limitations

> **Honest-claims statement:** This document describes the concrete security controls implemented and verified in this repository. It does **not** claim FlowDesk is "production ready", "100% secure", "penetration-tested", or "compliant" with healthcare regulations (HIPAA, DPDP, etc.). No independent penetration test or regulatory certification has been performed.

## 1. Threat Model

| Asset | Entry Point | Top Threats | Implemented Mitigations |
|---|---|---|---|
| Staff operations & urgency flag | `/api/queue/**`, `/api/resources/**`, `/api/staff/**` | Broken access control, role spoofing, self-granting urgency, receptionist escalating urgency | DB-sourced `StaffUser` lookup on every call; `active` & wall-clock `accessExpiresAt` enforced; `requireUrgencyPermission()` rejects `RECEPTIONIST` even with malformed DB flag; self-grant blocked; audited `EventLog` |
| Doctor queue privacy | `/api/queue`, `/api/resources` | Horizontal privilege escalation (IDOR across doctors) | `assertDoctorResourceScope()` restricts `DOCTOR` to their own `doctorResourceId` |
| Assignment integrity | `POST /api/queue/approve-call` | Double-submit / race conditions / stale UI approvals | Prisma `$transaction` re-checks eligibility + integer `version` optimistic lock (`409` on conflict) + 3 PostgreSQL partial unique indexes (`resource`, `step`, `patient`) |
| Patient status links | `/s/[token]`, `GET /api/public/status` | Token guessing, enumeration, PII leakage, cache/referrer leakage, brute force | 32-byte random token; stored only as `HMAC-SHA256(token, PUBLIC_TOKEN_PEPPER)`; constant-time comparison; identical `404` for invalid/expired/revoked; wall-clock DB-backed rate limiter; `no-store` / `noindex` / `no-referrer`; strict non-PII allowlist snapshot test |
| Demo / Chaos surface | `/api/simulation/**` | Exposing scenario/reset/clock mutations in production or deleting real data | Returns **`404`** when `DEMO_MODE=false`; requires `MANAGER` or unexpired `demoReviewer`; reset deletes strictly `simulationRunId`-tagged rows |
| Audit log integrity | `EventLog` table | Client timestamp spoofing or retroactive audit tampering | DB default `recordedAt` never accepted from client; PostgreSQL trigger `trg_event_log_immutable` blocks every `UPDATE` and non-demo `DELETE` |
| Cross-site & input abuse | All mutating routes | CSRF, mass assignment, oversized payloads, secret leaks | `assertSameOrigin()` checks `Origin`/`Referer`/`Host` vs `APP_URL`; Zod `.strict()` schemas; 64 KB body cap; pagination hard max `100`; PII-redacted JSON logger; generic `500` error shape |
| Runtime & browser security | HTTP responses, env, bundle | Missing headers, weak env config, leaked keys | CSP (self + Clerk allowlist, no `unsafe-eval`), HSTS, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options: DENY`, `poweredByHeader: false`; fail-fast `src/lib/env.ts`; `scripts/check-hardcoding.ts` + `.gitleaks.toml` + CI bundle scan |

## 2. Known Limitations & Disclosures

1. **No independent penetration test or security certification.**
2. **Local dev auth stub:** `DEV_AUTH_STUB=true` is used locally when Clerk keys are not provisioned. `src/lib/env.ts` strictly throws outside `NODE_ENV=development`, and dev routes return `404` when disabled — however live Clerk OAuth/invitation flows have **not** been tested against a real Clerk tenant yet.
3. **Database-backed rate limit trade-off:** Keyed by wall-clock window in PostgreSQL (`RateLimitBucket`), which is consistent across serverless instances, but under very high volumetric DDoS an edge WAF/Redis limiter should sit in front of the app.
4. **CSP `'unsafe-inline'`:** Next.js App Router scripts/styles currently allow `'unsafe-inline'` without per-request nonces. Adopting nonce-based CSP is recommended before any internet-facing deployment.
5. **Runtime dependency audit findings:** `npm audit --omit=dev` status is recorded verbatim in `docs/build-status.md`.
6. **Fictional data only:** Not designed to store or protect real PHI/PII.
