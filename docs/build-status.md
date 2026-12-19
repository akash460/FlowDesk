# FlowDesk — Build Status & Verification Log

**Last updated:** 2026-12-20 (Phase 0 — Audit & Planning)
**Active branch:** `main`
**Overall status:** `IN PROGRESS`
**Interview readiness:** `IN PROGRESS` (project not yet implemented)

Status labels: `PLANNED` | `IN PROGRESS` | `IMPLEMENTED` | `VERIFIED` | `PARTIAL` | `BLOCKED` | `NOT IMPLEMENTED`

---

## 1. Repository & Environment Baseline

- Workspace: `/Users/akashagrahari/Desktop/FlowDesk`
- Pre-existing files preserved: `PRODUCT_PRD .md` (1426 lines, space before `.md`), `The-Intelligent-Queue.pdf` (11 pages)
- Git initialized: `main` branch (`git init -b main`)
- Local toolchain observed: Node `v24.19.0`, npm `11.17.0`, Git `2.55.0`, `psql` 16.15 (Homebrew installed; server currently not responding on `127.0.0.1:5432` — will verify/start in Phase 1). `pnpm` and `docker` not installed.

---

## 2. Requirement Checklist

| ID | Area | Requirement | Priority | Status | Evidence / Link |
|---|---|---|---|---|---|
| P0-01 | Planning | Audit PRD + PDF, create implementation plan & learning docs | P0 | VERIFIED | `docs/implementation-plan.md`, `INTERVIEW_GUIDE.md` |
| P1-01 | Foundation | Next.js App Router, TS strict, Tailwind, UI primitives, ESLint, Vitest | P0 | VERIFIED | `package.json`, `tsconfig.json`, `eslint.config.mjs`, `vitest.config.ts` |
| P1-02 | Config | `src/lib/env.ts`, `.env.example`, dual clock, `policy.ts`, `logger.ts` | P0 | VERIFIED | `tests/unit/env.test.ts` (4/4), `tests/unit/clock.test.ts` (3/3) |
| P1-03 | Hygiene | `scripts/check-hardcoding.ts` + fixture tests + `.gitleaks.toml` | P1 | VERIFIED | `tests/unit/check-hardcoding.test.ts` (6/6), 0 violations |
| P1-04 | DB | Prisma schema, enums, constraints, indexes, migrations | P0 | VERIFIED | `prisma/migrations/20261219191603_init_flowdesk_schema/` applied to dev & test DBs |
| P1-05 | Seed | Capacity sanity check + deterministic seed (500 visits, 12 doctors, 8 stations, 10 tests) + prod safety guard | P0 | VERIFIED | `docs/simulation-evidence.md` (STATION 90.7%, DOCTOR 91.4%), idempotency checked |
| P2-01 | Engine | Pure eligibility, tiered priority, tie-breakers, resource matching, patient exclusivity, dependencies | P0 | VERIFIED | `src/lib/engine/`, `tests/unit/engine.test.ts` (16/16) |
| P2-02 | Engine | Multi-test smart routing, no-show hold, retained requeue credit, displacement credit, lazy `reconcile` | P0 | VERIFIED | `src/lib/engine/routing.ts`, `reconcile.ts`, `ranking.ts` |
| P2-03 | Engine | Deterministic ETA range (E1–E11 + property tests) & structured explainability | P0 | VERIFIED | `src/lib/engine/eta.ts`, `explain.ts`, `tests/unit/eta.test.ts` (12/12) |
| P2-04 | Tests | All pure engine / ETA / purity unit tests | P0 | VERIFIED | `npm run test:unit` (43/43 passing) |
| P2-05 | Bonus Sim | Pure deterministic FIFO vs FlowDesk discrete-event simulator | P2 | VERIFIED | `src/lib/engine/simulator.ts`, `scripts/run-comparison.ts`, `docs/simulation-evidence.md` |
| P3-01 | Auth | Clerk integration + DB `StaffUser` + `requireRole` + `canAssignUrgency` + `demoReviewer` + dev stub guard | P0 | VERIFIED | `src/lib/auth/index.ts`, `src/middleware.ts`, `tests/security/security-matrix.test.ts` |
| P3-02 | Security | Strict Zod `.strict()`, Origin checks, safe error shape, headers, rate limiting, HMAC public token | P0/P1 | VERIFIED | `src/lib/security/*`, `tests/security/security-matrix.test.ts` (6/6) |
| P3-03 | API | Patients, visits, dependencies, appointments, check-in, public status token lifecycle | P0 | VERIFIED | `src/app/api/{patients,visits,appointments,test-types,public/status}/` |
| P3-04 | Queue API | Recommend, transactional `approveAndCall` (optimistic `version` + `DecisionSnapshot`), start/complete/no-show/requeue/urgency/override | P0 | VERIFIED | `src/server/services/queueService.ts`, `tests/integration/queue-workflow.test.ts` (2/2) |
| P3-05 | Resources | Doctor delay, station outage, impacted tasks, reassignment proposal & approval | P0 | VERIFIED | `src/server/services/resourceService.ts`, `src/app/api/resources/` |
| P3-06 | Demo API | `DEMO_MODE`-gated Chaos Panel, DB `SimulationState` clock, isolated reset, insights/analytics | P1 | VERIFIED | `src/server/services/{simulationService,insightsService}.ts`, `src/app/api/simulation/` |
| P3-07 | Tests | Integration + security/permission/concurrency matrix | P1 | VERIFIED | `npm run test:integration` (2/2), `npm run test:security` (6/6) |
| P4-01 | UI | Design system + layout shell + Overview + Live Queue + "Why This Patient Next?" | P0 | VERIFIED | `src/components/*`, `src/app/(app)/{overview,queue}/`, `next build` (37/37 routes) |
| P4-02 | UI | Patients & Visits, Appointments, Doctors & Stations, Activity Log + DecisionSnapshot viewer | P0 | VERIFIED | `src/app/(app)/{patients,appointments,resources,activity}/` |
| P5-01 | UI | Chaos Panel + simulated clock (`SIMULATED` badge) | P1 | VERIFIED | `src/app/(app)/chaos/page.tsx` |
| P5-02 | UI | Mobile-first read-only public status page (`/s/[token]`) | P1 | VERIFIED | `src/app/s/[token]/page.tsx` |
| P5-03 | UI | Manager Insights ("Avoidable idle minutes") + FIFO comparison screen | P1/P2 | VERIFIED | `src/app/(app)/insights/page.tsx` |
| P6-01 | QA | Full checks: prisma, tests, typecheck, lint, hardcode scan, build, bundle scan, `npm audit` | P0 | VERIFIED | 51/51 Vitest tests, build clean, bundle clean, `npm audit` advisories recorded below |
| P6-02 | CI | GitHub Actions workflow, `SECURITY.md`, `LICENSE` | P1 | VERIFIED | `.github/workflows/ci.yml`, `SECURITY.md`, `LICENSE` |
| P6-03 | Docs | README, architecture, DB design, solution design, API ref, reflection, demo script, security, operations, config, change playbook | P0 | VERIFIED | All 15+ docs present and grounded in real code |

---

## 3. Milestone Commits & Verification Results

| Milestone | Commit | Message | Key Checks Executed | Result | Known Issues |
|---|---|---|---|---|---|
| Phase 0 | `92f55f1` | `docs: add implementation plan and baseline tracking` | `git init -b main`, read full PRD & PDF, inspect toolchain | Pass | Local PG 16 verified accepting connections in Phase 1; Clerk/Neon credentials not supplied |
| Phase 1 | `2d3c0a2` | `feat(db): initialize foundation, validated config, schema, and seed` | `prisma validate/generate/migrate deploy` (dev+test), `seed:capacity`, `seed:day-start` (x2), `test:unit` (13/13), `check:hardcoding` (0), `typecheck` (0), `lint` (0) | Pass | `npm install` reported 10 transitive audit findings (will inspect `npm audit --omit=dev` in Phase 6) |
| Phase 2 | `237ca6d` | `feat(engine): implement pure scheduling engine, ETA, and simulator` | `test:unit` (43/43), `scripts/run-comparison.ts`, `check:hardcoding` (0), `typecheck` (0), `lint` (0) | Pass | Simulator showed mixed result honestly (`maxWait` 142→136, `>=90m` 156→201); documented in `docs/simulation-evidence.md` |
| Phase 3 | `a6d6240` | `feat(api): add authenticated services, REST routes, and security tests` | `test:integration` (2/2), `test:security` (6/6), `check:hardcoding` (0), `typecheck` (0), `lint` (0) | Pass | Live Clerk OAuth not exercised without Clerk keys; dev stub restricted strictly to `NODE_ENV=development && DEV_AUTH_STUB=true` |
| Phase 4–6 | *(pending commit)* | `feat(ui): build FlowDesk dashboard, scenarios, status page, and docs` | `lint` (0), `typecheck` (0), `check:hardcoding` (0), `next build` (37/37 routes), `.next/static` secret scan (0), `npm audit --omit=dev` (7 advisories) | Pass (with documented audit notes) | Major-version upgrades (`prisma` 7, `next` 16, `zod` 4) deferred; Playwright visual E2E not executed |

---

## 4. Current Known Limitations & Open Risks

- No live Clerk OAuth tenant or Neon cloud database configured yet; local PostgreSQL 16 and guarded `DEV_AUTH_STUB` (dev-only) are used for local execution.
- `npm audit --omit=dev` reported **7 advisories (1 moderate, 6 high)** — all tied to major-version upgrades deferred intentionally to avoid breaking Prisma 6/Next 15/Zod 3: `deepmerge-ts`/`effect` (via `prisma@6`), `postcss` (via `next@15`), and `zod@3 <4.6.6` (mitigated partially by our 64 KB body cap and bounded `.strict()` array schemas).
- Playwright browser automation and live SSE streaming were cut per PRD 19.2 cut order; visual review should be run locally via `npm run dev` when recording the 3–5 minute demo.
- `PRODUCT_PRD .md` has a space before `.md` in the filesystem; preserved as-is to avoid modifying user files.
- **Note:** GitHub Actions workflow `.github/workflows/ci.yml` is committed but not executed remotely (no push performed without explicit user authorization).
