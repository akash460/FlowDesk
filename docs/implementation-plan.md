# FlowDesk — Implementation Plan

**Status:** IN PROGRESS (Phase 0 complete upon commit)
**Primary Assessment Source:** `The-Intelligent-Queue.pdf` (11 pages)
**Detailed Specification:** `PRODUCT_PRD .md` (Version 3.2 — note existing filename contains a space before `.md`; preserved unchanged)
**Branch Strategy:** `main` branch only, Conventional Commits after each verified milestone

---

## 1. Conflict & Alignment Audit (Assessment PDF vs PRD v3.2)

| Topic | Assessment PDF (`The-Intelligent-Queue.pdf`) | PRD v3.2 (`PRODUCT_PRD .md`) | Resolution |
|---|---|---|---|
| Tech stack | Open technology stack | Next.js App Router, TypeScript strict, Tailwind CSS, shadcn/ui, Prisma, PostgreSQL (Neon-compatible), Clerk, Zod, Vitest, GitHub Actions | Aligned — PRD narrows the open choice. Local PostgreSQL 16 used for dev/test when Neon credentials are not provided. |
| Authentication | Optional ("you decide whether it is important") | Clerk staff auth + DB-sourced roles + `canAssignUrgency` + `demoReviewer` + deny-by-default; dev-only `DEV_AUTH_STUB=true` allowed only when `NODE_ENV=development` | Aligned — implement full Clerk integration contract and strict DB role/permission checks; guard `DEV_AUTH_STUB` strictly so production builds reject it. |
| Scenarios | Choose the most illustrative scenarios | 12 scenarios matching PDF p.5, implemented via Chaos Panel + deterministic fixtures | Aligned — build all 12 scenarios cleanly as deterministic fixtures/actions. |
| Time budget | ~8 hours recommended inside 72-hour window | Prioritise P0 → P1 → P2 with strict cut order | Aligned — deliver complete verified P0 and high-value P1 before bonus P2 FIFO simulator. |
| AI disclosure | Allowed; briefly describe how AI was used and own all code | Explicit AI-usage disclosure in README & reflection + Explain-as-you-build system | Aligned. |
| Filename note | N/A | PRD refers to `/PRODUCT_PRD.md`, actual repo file is `PRODUCT_PRD .md` | Preserve user's file unmodified; document exact filename everywhere. |

---

## 2. Architecture Overview (Target Modular Monolith)

```text
Browser UI (React / Next.js App Router / Tailwind / Recharts / Lucide)
   │
   ├── Staff Routes (Auth via Clerk or guarded DEV_AUTH_STUB in dev only)
   │      └── API Route Handlers (strict Zod, Origin check, requireRole / requireUrgencyPermission / requireDemoReviewer)
   │             └── Application Services (reconcile, registration, queue approval, disruptions, chaos, insights)
   │                    ├── Pure Scheduling Engine (src/lib/engine — zero React/Prisma/Clerk/env/clock imports)
   │                    ├── Clock Provider (operationalNow vs wallClockNow)
   │                    └── Prisma Repositories & Transactions (optimistic version checks, append-only EventLog)
   │                           └── PostgreSQL (local PG 16 in dev/test; Neon TLS in prod)
   │
   └── Public Patient Status Route (/s/[token] -> GET /api/public/status)
          └── HMAC-SHA256 token hash lookup, constant-time compare, wall-clock expiry, rate limiter, field allowlist
```

---

## 3. Phases, Milestones, Dependencies & Priorities

### Phase 0 — Audit & Planning (`P0`)
- Read `PRODUCT_PRD .md` (all 1426 lines) and `The-Intelligent-Queue.pdf` (all 11 pages).
- Inspect workspace, Node/npm/PostgreSQL tools, initialize Git repo on `main`.
- Create `.gitignore`, `docs/implementation-plan.md`, `docs/build-status.md`, `docs/decision-log.md`, `docs/learning-notes.md`, `INTERVIEW_GUIDE.md`.
- **Acceptance:** Planning docs reflect exact repo state; `main` branch active; initial docs commit recorded.

### Phase 1 — Project Foundation (`P0`)
- Initialize Next.js App Router (TypeScript strict, Tailwind CSS, ESLint, shadcn-style UI primitives, Lucide, Recharts, Zod, Prisma, Vitest, Clerk SDK).
- Create `.env.example` (safe `FAKE_`/`EXAMPLE_` placeholders only), `src/lib/env.ts` (Zod fail-fast; sole `process.env` reader in `src/`), `src/lib/clock/index.ts` (`operationalNow` / `wallClockNow`), `src/lib/logger.ts` (structured JSON logs without PII), `src/lib/engine/policy.ts` (Zod-validated typed policy with `policyVersion`).
- Create `scripts/check-hardcoding.ts` + positive/negative fixture tests and `.gitleaks.toml`.
- Design `prisma/schema.prisma` (normalized entities, enums, indexes, optimistic `version` fields, dual-time `EventLog`, `PublicStatusToken`, `SimulationState`, `PolicyConfig`, `SimulationRun`).
- Perform capacity sanity check (PRD 9.3) BEFORE seeding, targeting 80–95% full-day offered demand-to-capacity ratio with morning peak >100%. Record in `docs/simulation-evidence.md`.
- Write migrations and deterministic idempotent seed script (`seed:day-start`, `seed:midday`, scenario fixtures) with production safety guard (`ALLOW_SEED=true` + typed confirmation).
- **Acceptance:** `prisma validate`, migrations, capacity report, seed, `env.ts` fail-fast test, hardcoding checker + fixtures, typecheck, lint pass.

### Phase 2 — Pure Queue Engine & Tests (`P0`)
- Implement pure modules under `src/lib/engine/`:
  - `types.ts`, `policy.ts`, `eligibility.ts`, `ranking.ts`, `routing.ts`, `eta.ts`, `explain.ts`, `reconcile.ts`, `index.ts`.
  - Also `src/lib/engine/simulator.ts` (in-memory deterministic discrete-event FIFO vs FlowDesk simulator — bonus P2, kept cleanly pure and fast).
- Verify ZERO imports of React, Next.js, Prisma, Clerk, `process.env`, `Date.now`, `new Date`, `wallClockNow`, or `Math.random` inside `src/lib/engine/`.
- Write comprehensive Vitest suite covering all 34 engine/ETA/time-domain rules including exact E1–E11 ranges, property tests, policy-change sensitivity, and determinism.
- **Acceptance:** All pure engine tests pass deterministically; no impure imports.

### Phase 3 — Backend APIs, Auth, Security & Integrity (`P0` / `P1`)
- Implement DB-backed auth guards (`src/lib/auth/`): Clerk integration + DB `StaffUser` lookup + `requireRole`, `requireUrgencyPermission`, `requireDemoReviewer`, `accessExpiresAt` (wall-clock), `active` check, strictly dev-only `DEV_AUTH_STUB` rejected in production.
- Implement security helpers: Origin/Host CSRF check, safe `{ error: { code, message, requestId } }` handler, strict `.strict()` Zod request schemas, pagination caps (default 25, max 100), HMAC-SHA256 public token helper with constant-time compare, DB-backed/rate-limit middleware, security headers (CSP, HSTS, nosniff, Referrer-Policy, Permissions-Policy, `frame-ancestors 'none'`, no `X-Powered-By`).
- Implement Prisma repositories and transactional application services (`src/server/services/`):
  - `reconcileService` (idempotent lazy `reconcile(operationalNow)`).
  - `patientVisitService` (patients, visits, multi-step dependencies with cycle detection, check-in, appointment grace/late/early-fit, public token issue/regenerate/revoke).
  - `queueService` (recommendations, transactional `approveAndCall` with optimistic `version` check & `DecisionSnapshot`, `start`, `complete`, `noShow`, `requeue` with retained credit, `assignUrgency` with permission & reason, `override`).
  - `resourceService` (doctors, stations, delays, outages, impacted tasks, proposed compatible reassignment + audited approval).
  - `simulationService` (demo-gated `DEMO_MODE=true`, DB-stored `SimulationState`, clock advance/reset isolated by `simulationRunId`, all scenario triggers, FIFO vs FlowDesk run persistence).
  - `insightsService` (real DB aggregates, avoidable idle minutes + root-cause breakdown, rule-based bottleneck suggestions, analytics).
- Implement REST Route Handlers under `src/app/api/**` including `/api/health`, `/api/ready`, `/api/public/status`, and all staff/manager/demo endpoints.
- Write integration and security test suite covering the full 31-case matrix in PRD 16.3.
- **Acceptance:** Integration + security tests pass; concurrent approval test yields exactly one 200 and one 409; `DEMO_MODE=false` returns 404 on simulation endpoints.

### Phase 4 — Frontend Design System & Core Workflows (`P0`)
- Establish reusable design system (light healthcare ops SaaS: white/neutral surfaces, deep navy sidebar, restrained blue/indigo primary, teal secondary, DM Sans font, crisp tabular numbers, accessible badges, dialogs, drawers, tables, empty/loading/error states).
- Build screens wired to real APIs:
  - `/` (landing / sign-in entry or redirect depending on auth state)
  - `/overview` (Operations Overview with live DB stats, bottleneck link, compact activity stream)
  - `/queue` (Live Queue — highest visual priority, filters, "Why This Patient Next?" explainability panel, multi-test next-step routing, Approve & Call Next, Start, Complete, No-Show, Requeue, Urgent modal, Early Fit, Reassignment)
  - `/patients` (Patients & Visits registration, multi-test creation with dependencies, check-in, status link generation/revocation)
  - `/appointments` (Appointments list, late/early status, check-in, rebook, cancel)
  - `/resources` (Doctors & Stations availability, delay/outage dialogs, impacted tasks, reassignment proposal/approval)
  - `/activity` (Append-only Activity Log with persisted `DecisionSnapshot` viewer)
  - `/login` / Clerk Sign-In & clearly labeled dev-only session selector when `NODE_ENV=development && DEV_AUTH_STUB=true` (never compiled as bypass in production).
- Error boundaries, branded 404/500 pages, `aria-live` queue refresh announcements.

### Phase 5 — Scenarios, Status Page, Insights & FIFO Comparison (`P1` / `P2`)
- `/chaos` (Chaos Panel + Simulated Clock with `SIMULATED` badge — gated by `DEMO_MODE=true` and Manager/`demoReviewer` scope; reset, +5/+15/+30 min, burst 15, urgent case, doctor 45m late, station 60m outage, overrun 15→40, no-show & return, early arrival, late arrival, prolonged wait).
- `/s/[token]` (Mobile-first hardened public read-only patient status page: opaque reference, status, ETA range estimate, next-step instruction, updated timestamp, zero PII).
- `/insights` (Manager Bottleneck Dashboard with Recharts stacked "Avoidable Idle Minutes" root-cause chart, queue depth, service wait metrics, rule-based suggestions).
- `/insights/comparison` (FIFO vs FlowDesk deterministic simulator runner & results view, backed by `SimulationRun`, honestly labelled as fictional simulation data).
- Visual QA across 360px, 768px, and 1280px+ viewports using screenshots/browser check if available.

### Phase 6 — QA, Security Review, CI & Final Documentation (`P0`)
- Run full quality gates: `prisma validate`, migrations, seed, Vitest (unit + integration + security), `tsc --noEmit`, ESLint, `scripts/check-hardcoding.ts`, production `next build`, bundle secret scan on `.next/static`, `npm audit --omit=dev`.
- Add `.github/workflows/ci.yml`, `SECURITY.md`, `LICENSE`.
- Complete all required docs:
  - `README.md` (setup, env, DB, seed, run, test, build, security notes, config, AI disclosure)
  - `docs/architecture.md`, `docs/database-design.md`, `docs/solution-design.md`, `docs/api-reference.md`, `docs/reflection.md`, `docs/demo-script.md`, `docs/security.md`, `docs/operations.md`, `docs/configuration.md`, `docs/change-playbook.md`, `docs/simulation-evidence.md`
  - Finalize `INTERVIEW_GUIDE.md`, `docs/learning-notes.md`, `docs/decision-log.md`, `docs/build-status.md`.
- Spot-check `git log -p` for secrets, ensure no `.env` tracked, no TODO/FIXME/debugger/console.log in `src/`.

---

## 4. Cut Order (if constrained)
1. Playwright browser test suite
2. SSE streaming (use clean polling + mutation refresh)
3. Extra animations / configuration editing screens
4. FIFO UI polish (keep pure simulator script + `docs/simulation-evidence.md`)

**Never cut:** pure engine + tests, PostgreSQL persistence, explainability, Live Queue, doctor delay & station outage flows, server-side RBAC + `canAssignUrgency`, public token hardening, honest docs & interview guide.

---

## 5. Key Risks & Mitigations

| Risk | Mitigation |
|---|---|
| No Clerk / Neon credentials in local workspace | Use local PostgreSQL 16 via Homebrew (`DATABASE_URL`/`DIRECT_URL`) and strictly dev-only `DEV_AUTH_STUB` rejected when `NODE_ENV !== 'development'`. Keep real Clerk & Neon TLS config paths wired and tested. |
| Sandbox network restrictions for `npm install` or local DB socket | Try sandboxed first; elevate only the exact command needing network/DB access. |
| Queue contention dataset too empty or overloaded | Compute capacity sanity check (PRD 9.3) before finalizing seed parameters; record numbers in `docs/simulation-evidence.md`. |
| Double-assignment race condition | Integer `version` optimistic locking inside Prisma `$transaction` with full eligibility re-check; verified by concurrent test (one 200, one 409). |
| Simulated clock accidentally expiring tokens/sessions | Strict `operationalNow()` vs `wallClockNow()` separation; database default `recordedAt`; unit & integration tests verifying simulated time jumps do not expire tokens/access. |
| Dependency version mismatches (Next.js / Prisma / Clerk / Tailwind) | Install mutually compatible major versions, inspect `package.json`, verify `tsc`, `lint`, `prisma validate`, and `next build`. |
