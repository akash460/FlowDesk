# FlowDesk — The Intelligent Queue

**Explainable, resource-aware patient-flow orchestrator for diagnostic centres.**
*(Full-Stack Engineering Assessment — fictional sample data only)*

> **Honest scope note:** FlowDesk is an assessment application built with sound engineering and security practices. It is **not** certified, penetration-tested, or intended for real patient data (PHI/PII), medical diagnosis, or automated clinical triage.

---

## Key Features Implemented

- **Two-Stage Pure Scheduling Engine (`src/lib/engine/`):** Zero React, Prisma, Clerk, `process.env`, `Date.now()`, or `Math.random()`. Enforces hard eligibility (patient exclusivity, dependencies, resource compatibility, shifts, breaks, outages, delays, called-resource holds, appointment early/grace rules) before transparent minute-unit ranking (Tier 0 staff-designated urgent, Tier 1 prolonged wait `>= 90 min`, Tier 2 effective wait + `20 min` in-window appointment bonus, deterministic tie-breakers).
- **"Why This Patient Next?" Explainability & DecisionSnapshot:** Structured explanations derived directly from the winning and runner-up decision records. Approving "Call Next" persists the top-5 ranked candidates, policy version, and FNV-1a policy hash inside append-only `EventLog`.
- **Deterministic ETA Ranges (E1–E11 verified):** Greedy list simulation over current ranked queue + rolling duration mean (last 5 completed tasks, min 3 samples), `limitedHistory` wider buffer, and explicit `RESOURCE_UNAVAILABLE` / `DEPENDENCY_ETA_UNAVAILABLE` states — never single-minute promises.
- **Transactional Approval & Optimistic Concurrency:** `VisitStep` and `Resource` use integer `version` checks inside PostgreSQL `$transaction`, backed by PostgreSQL **partial unique indexes** on `ResourceAssignment` (`WHERE state IN ('RESERVED','ACTIVE')`) enforcing one active assignment per resource, per step, and per patient.
- **Dual Time Domains:** `resolveOperationalNow()` drives appointments, waits, holds, delays, outages, and ETAs (simulated in `DEMO_MODE`); `wallClockNow()` drives audit `recordedAt` (DB default), token expiry, reviewer access expiry, and DB-backed rate limiting.
- **Hardened Tokenised Patient Status Page (`/s/[token]`):** 32-byte random token stored only as `HMAC-SHA256(token, PUBLIC_TOKEN_PEPPER)`, constant-time comparison, DB-backed rate limiting, `Cache-Control: no-store`, `X-Robots-Tag: noindex`, `Referrer-Policy: no-referrer`, identical generic 404 on invalid/expired/revoked tokens, and strict non-PII allowlist.
- **Chaos Panel & Simulated Clock (`/chaos`):** `DEMO_MODE`-gated (returns 404 when false), isolated to demo-tagged `simulationRunId`, with repeatable triggers (15 walk-in burst, urgent insert, 45m doctor delay, 60m station outage, 15→40m overrun, no-show & return, 92m waiter, early/late arrival, multi-test dependency).
- **Manager Insights (`/insights`):** Real DB-computed **Avoidable Idle Minutes** stacked root-cause chart, rule-based bottleneck suggestions, service wait/duration metrics, and an in-memory **FIFO vs FlowDesk** deterministic simulation runner.
- **Role-Based Access Control:** Clerk integration contract + PostgreSQL `StaffUser` lookup + explicit `canAssignUrgency` (allowed only for `DOCTOR`/`MANAGER`, never `RECEPTIONIST`, never self-granted) + object-level doctor queue scoping.

---

## Tech Stack

- **Framework:** Next.js 15 App Router, React 19, TypeScript (strict mode)
- **Styling & Viz:** Tailwind CSS v4, self-hosted DM Sans (`@fontsource/dm-sans`), Lucide icons, Recharts
- **Database:** PostgreSQL 16 (local dev/test) / Neon PostgreSQL compatible (TLS `sslmode=require`), Prisma 6
- **Auth & Validation:** Clerk SDK (plus strictly guarded dev-only `DEV_AUTH_STUB` rejected outside `development`), Zod v3 (`.strict()`)
- **Testing & Hygiene:** Vitest 3, `scripts/check-hardcoding.ts`, `.gitleaks.toml`, GitHub Actions CI

---

## Local Setup & Commands

```bash
# 1. Install dependencies
npm install

# 2. Configure local environment
cp .env.example .env
# Edit .env with your local PostgreSQL DATABASE_URL / DIRECT_URL and a 32+ char PUBLIC_TOKEN_PEPPER.
# Leave DEV_AUTH_STUB="true" ONLY for local development without Clerk credentials.

# 3. Validate schema, generate client, apply migrations
npm run prisma:validate
npm run prisma:generate
npm run prisma:migrate:deploy

# 4. Run capacity sanity check (PRD 9.3) before seeding
npm run seed:capacity

# 5. Seed deterministic fictional dataset (500 visits, 12 doctors, 8 stations, 10 test types)
npm run seed:day-start
# Or load the 11:00 snapshot with historical completions & one outage:
npm run seed:midday

# 6. Start development server
npm run dev
# Open http://localhost:3000 -> Sign In
```

### Verification & QA Commands

```bash
npm run test:unit          # Pure engine, ETA E1-E11, simulator, env, clock, hardcode fixtures
npm run test:integration   # Real PostgreSQL workflows & concurrent 409 approval test
npm run test:security      # Permission matrix, urgency flag, HMAC token, headers, immutability trigger
npm run check:hardcoding   # Scoped secret/process.env/URL/engine-purity/TODO scanner
npm run typecheck          # tsc --noEmit
npm run lint               # eslint . --max-warnings=0
npm run build              # Next.js production build
```

---

## Configuration

All scheduling thresholds live in `src/lib/engine/policy.ts` (`DEFAULT_SCHEDULING_POLICY`, Zod-validated) with optional audited overrides via `PolicyConfig` in PostgreSQL. Runtime configuration is validated fail-fast by `src/lib/env.ts` (sole authorized `process.env` reader under `src/`). See [`docs/configuration.md`](docs/configuration.md).

## Security Notes

- Startup rejects `DEV_AUTH_STUB=true` whenever `NODE_ENV !== "development"` and rejects placeholder secrets in production.
- `DEMO_MODE=false` returns HTTP 404 on every `/api/simulation/*` endpoint.
- `EventLog` is guarded by a PostgreSQL trigger forbidding all `UPDATE` operations and blocking `DELETE` on non-demo rows.
- See [`docs/security.md`](docs/security.md) and [`SECURITY.md`](SECURITY.md).

## Documentation Map

- [`INTERVIEW_GUIDE.md`](INTERVIEW_GUIDE.md) — candidate study handbook & Q&A
- [`docs/implementation-plan.md`](docs/implementation-plan.md) — phased build plan & alignment audit
- [`docs/build-status.md`](docs/build-status.md) — verification matrix, commit hashes, known limits
- [`docs/solution-design.md`](docs/solution-design.md) — problem framing, challenged assumptions, trade-offs
- [`docs/architecture.md`](docs/architecture.md) — system & sequence diagrams (Mermaid)
- [`docs/database-design.md`](docs/database-design.md) — ER diagram & integrity constraints
- [`docs/api-reference.md`](docs/api-reference.md) — REST endpoints & auth rules
- [`docs/simulation-evidence.md`](docs/simulation-evidence.md) — capacity check & exact FIFO vs FlowDesk results
- [`docs/security.md`](docs/security.md) — threat model, controls, honest limitations
- [`docs/operations.md`](docs/operations.md) — deployment, migration, backup, secret rotation
- [`docs/configuration.md`](docs/configuration.md) — every policy & env setting
- [`docs/change-playbook.md`](docs/change-playbook.md) — 3 rehearsed live-change exercises
- [`docs/demo-script.md`](docs/demo-script.md) — 3–5 minute demo recording script
- [`docs/development-process.md`](docs/development-process.md) — multi-tool workflow (ChatGPT → Claude → Antigravity → manual QA)
- [`docs/reflection.md`](docs/reflection.md) — assessment reflection answers
- [`docs/learning-notes.md`](docs/learning-notes.md) — Hinglish & English explain-as-you-build journal
- [`docs/decision-log.md`](docs/decision-log.md) — architecture decision records

## AI-Usage Disclosure

FlowDesk followed a structured, transparent multi-tool workflow (detailed in [`docs/development-process.md`](docs/development-process.md)): ChatGPT and Claude were used iteratively across 5–6 review rounds to shape and refine `PRODUCT_PRD .md` (v3.2), and Antigravity assisted with implementation, automated testing, and browser QA. The developer personally tested the running app, flagged real bugs (such as the dev CSP hydration freeze and non-technical UX/copy issues), drove the minimal light redesign, and verified all reported metrics against real test runs. Unverified items (e.g., live Clerk OAuth and Neon cloud deployment) are disclosed explicitly in `docs/build-status.md` and `docs/security.md`.
