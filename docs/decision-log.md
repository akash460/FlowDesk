# FlowDesk — Architecture Decision Log

Status labels: `PROPOSED` | `IMPLEMENTED` | `VERIFIED` | `SUPERSEDED`

---

## ADR-001: Modular Monolith with Pure TypeScript Scheduling Engine
- **Context:** Diagnostic centre coordinates ~500 daily patients, 12 doctors, 8 stations, and 10 test types within an 8-hour assessment budget.
- **Options considered:** (a) Separate scheduling microservice, (b) SQL/stored-procedure queue ranking, (c) Modular monolith (Next.js App Router) with a pure TypeScript engine under `src/lib/engine/`.
- **Chosen option:** (c) Modular monolith + pure engine.
- **Why it fits:** Zero network overhead between API and engine, deterministic unit testing with injected clock/policy (no DB mocking needed), easy to explain end-to-end in an interview, and reuses the exact same engine in both live APIs and the in-memory FIFO vs FlowDesk simulator.
- **Trade-off / limitation:** Single runtime process; scaling to 5,000+ patients across multiple clinics would require per-location partitioning and background workers.
- **Status:** `VERIFIED` (Phase 2 — `src/lib/engine/`, `tests/unit/engine.test.ts` 16/16)
- **Links:** `src/lib/engine/`

## ADR-002: Two-Stage Scheduling (Eligibility Gate Before Tiered Ranking)
- **Context:** A single numeric score or FIFO list risks assigning blocked, incompatible, or already-busy patients.
- **Options considered:** (a) Weighted formula mixing eligibility penalties with wait time, (b) Hard eligibility filter followed by transparent tier + minute-unit ranking.
- **Chosen option:** (b) Eligibility gate → Tier 0 (staff urgent) → Tier 1 (`effectiveWait >= 90m`) → Tier 2 (`effectiveWait + appointmentBonus`) → deterministic tie-breakers.
- **Why it fits:** Hard safety/operational invariants cannot be overridden by waiting long; scores are expressed in plain minutes, making "Why This Patient Next?" directly explainable.
- **Trade-off / limitation:** Static threshold values (90m, 20m bonus) are fictional product assumptions rather than statistically tuned parameters; our FIFO comparison proved the 20m bonus reduces max wait (`142→136m`) while increasing `>=90m` waits (`156→201`) during peak morning surge.
- **Status:** `VERIFIED` (Phase 2 — `src/lib/engine/eligibility.ts`, `ranking.ts`, `docs/simulation-evidence.md`)
- **Links:** `src/lib/engine/eligibility.ts`, `src/lib/engine/ranking.ts`

## ADR-003: Dual Time Domains (`operationalNow` vs `wallClockNow`)
- **Context:** Demo mode requires a simulated clock (starting 08:00 `Asia/Kolkata`, advancing +5/+15/+30m) without expiring auth sessions, reviewer access, or public status tokens, and without corrupting audit chronology.
- **Options considered:** (a) Mock global `Date.now()`, (b) Separate `operationalNow()` and `wallClockNow()` providers with DB-persisted `SimulationState` and DB-default `EventLog.recordedAt`.
- **Chosen option:** (b) Explicit dual time domains.
- **Why it fits:** Serverless-safe (no in-memory clock drift across invocations), keeps audit ordering trustworthy, and guarantees advancing demo time never invalidates tokens/sessions.
- **Trade-off / limitation:** Developers must consciously pass `operationalNow` to domain rules and `wallClockNow` to security code; enforced by `scripts/check-hardcoding.ts` and tests.
- **Status:** `VERIFIED` (Phase 1 & 3 — `src/lib/clock/index.ts`, `tests/unit/clock.test.ts`, `tests/integration/queue-workflow.test.ts`)
- **Links:** `src/lib/clock/index.ts`, `tests/unit/clock.test.ts`

## ADR-004: Optimistic Concurrency (`version`) + Lazy Idempotent Reconciliation
- **Context:** Vercel/serverless deployments cannot rely on background timers for no-show expiry, and two receptionists clicking "Call next" concurrently must not double-assign a patient or resource.
- **Options considered:** (a) Background cron/worker + pessimistic table locks, (b) Lazy `reconcile(operationalNow)` inside transactions + integer `version` check (`WHERE id = ? AND version = ?`).
- **Chosen option:** (b) Lazy reconciliation + optimistic locking, backed by 3 PostgreSQL partial unique indexes (`resource`, `step`, `patient`).
- **Why it fits:** Serverless-safe, avoids lock contention, detects stale UI recommendations cleanly with HTTP 409 so the UI refreshes.
- **Trade-off / limitation:** Idle time transitions are materialized only on the next read/mutation (acceptable for request-driven UI and polling); under extreme contention, clients may see more 409 retries.
- **Status:** `VERIFIED` (Phase 3 — `src/server/services/queueService.ts`, `reconcileService.ts`, `tests/integration/queue-workflow.test.ts`)
- **Links:** `src/server/services/queueService.ts`, `prisma/migrations/20261219191603_init_flowdesk_schema/migration.sql`

## ADR-005: Clerk Auth Contract + DB-Sourced Roles + Explicit `canAssignUrgency`
- **Context:** Assessment PDF makes auth optional, while PRD v3.2 mandates Clerk, DB-backed roles, explicit `canAssignUrgency` (only DOCTOR/MANAGER), and time-limited `demoReviewer`. Local environment lacks Clerk credentials right now.
- **Options considered:** (a) Skip auth completely, (b) Hardcode role switcher in production, (c) Real Clerk path + DB `StaffUser` guard + strictly gated `DEV_AUTH_STUB` allowed ONLY when `NODE_ENV=development && DEV_AUTH_STUB=true` (rejected in prod by `src/lib/env.ts`).
- **Chosen option:** (c).
- **Why it fits:** Demonstrates real server-side authorization, urgency permission matrix, and reviewer expiry locally while staying ready for Clerk keys without adding any production auth bypass.
- **Trade-off / limitation:** Live Clerk OAuth/invitation flows cannot be exercised against real Clerk servers until credentials are configured.
- **Status:** `VERIFIED` (Phase 3 — `src/lib/auth/index.ts`, `tests/security/security-matrix.test.ts` 6/6)
- **Links:** `src/lib/auth/index.ts`, `src/lib/env.ts`

## ADR-006: Deterministic ETA Ranges Instead of Single-Minute Promises
- **Context:** Assessment patient quote exposes why exact promises ("20 minutes") break immediately during overruns or outages.
- **Options considered:** (a) Single point estimate, (b) ML wait prediction, (c) Greedy list-scheduling simulation over current ranked queue + rolling duration mean (last 5, min 3) + proportional buffer rounded to 5m, with explicit unavailable states.
- **Chosen option:** (c).
- **Why it fits:** Transparent, deterministic, testable (E1–E11), communicates uncertainty honestly, and avoids inventing ML accuracy on fictional data.
- **Trade-off / limitation:** Does not predict future arrivals, future urgent insertions, or unapproved reassignments.
- **Status:** `VERIFIED` (Phase 2 — `src/lib/engine/eta.ts`, `tests/unit/eta.test.ts` 12/12)
- **Links:** `src/lib/engine/eta.ts`, `tests/unit/eta.test.ts`

## ADR-007: Preserving `PRODUCT_PRD .md` Filename
- **Context:** Existing workspace contains `PRODUCT_PRD .md` with a space before `.md`, while the PRD text references `/PRODUCT_PRD.md`.
- **Options considered:** (a) Rename file, (b) Duplicate file, (c) Preserve user file unchanged and reference its actual path in docs.
- **Chosen option:** (c).
- **Why it fits:** Preserves existing user changes without risking confusion or duplicated spec files.
- **Trade-off / limitation:** Minor spacing quirk in path when referencing the file in shell/docs.
- **Status:** `VERIFIED` (Phase 0)
