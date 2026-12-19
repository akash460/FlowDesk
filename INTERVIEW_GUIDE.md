# FlowDesk — Interview Guide & Candidate Study Handbook

**Status:** `IN PROGRESS` (Application, tests, and docs **VERIFIED**; candidate speaking practice remains with you!)
**Source of Truth for Requirements:** `PRODUCT_PRD .md` (v3.2) & `The-Intelligent-Queue.pdf`

> Every file path, symbol, API route, database constraint, metric, and test count below comes from the **actual implemented repository**. Unverified or deferred items (e.g., live Clerk OAuth, Neon TLS deployment, Playwright E2E, runtime `npm audit` major upgrades) are explicitly disclosed.

---

## 1. Quick Pitches (Practice Aloud — Do Not Memorise Verbatim)

### 20-Second Intro
"FlowDesk is an explainable, resource-aware patient-flow orchestrator for diagnostic centres. Instead of a single token list, it tracks patients, multi-step test dependencies, and compatible doctors or machines, recommends who should go next with clear reasons, and communicates honest ETA ranges while keeping authorised staff in control."

### 60–90-Second Pitch
- **Problem:** A diagnostic centre (~500 patients/day, 12 doctors, 8 stations, 10 test types) mixes appointments, walk-ins, urgent cases, multi-test dependencies, delays, and outages. One FIFO list cannot enforce compatibility, patient exclusivity, or realistic wait expectations.
- **Solution:** A modular monolith in Next.js 15 App Router, TypeScript strict mode, Prisma 6, and PostgreSQL. The heart is a **pure TypeScript scheduling engine** (`src/lib/engine/`) using two-stage decisions: hard eligibility filtering first, then minute-unit tiered ranking (Tier 0 staff-designated urgent, Tier 1 `>= 90 min` prolonged wait, Tier 2 effective wait + `20 min` appointment bonus) with deterministic tie-breakers.
- **Reliability & Security:** Transactional approvals use optimistic `version` checks backed by **three PostgreSQL partial unique indexes** (one active assignment per resource, step, and patient), idempotent lazy reconciliation (`reconcileState`) for serverless hosting, dual time domains (`resolveOperationalNow` vs `wallClockNow`), append-only `EventLog` guarded by a PostgreSQL trigger, explicit `canAssignUrgency` permissions, `DEMO_MODE`-gated chaos controls, and HMAC-hashed read-only patient status links (`/s/[token]`).
- **Evidence:** Verified with **51 Vitest tests** (`43` unit incl. ETA vectors E1–E11 + `2` integration incl. concurrent 409 approval + `6` security/permission matrix), calibrated capacity check (`STATION 90.7%`, `DOCTOR 91.4%`), and a clean Next.js production build (37/37 routes).
- **Honest AI & Ownership Note:** AI tooling helped accelerate architecture scaffolding, code generation, tests, and docs. I review and own the business rules, trade-offs, security boundaries, and verification results — including an honest simulator result where FlowDesk lowered max wait (`142 → 136 min`) while raising `>= 90 min` waits (`156 → 201`).

---

## 2. Technical Deep-Dive on the Queue Engine (2–3 Minutes)

1. **Why pure?** `src/lib/engine/` imports zero React, Next.js, Prisma, Clerk, `process.env`, `Date.now()`, `new Date()`, or `Math.random()`. Callers inject `nowMs` and `policy` (`tests/unit/engine.test.ts` test #34 verifies this statically).
2. **Stage A (`eligibility.ts` — `getEligibleTasks`):** Checks visit active, patient present, patient exclusivity (`getBusyPatientIds`), startable status, all dependencies complete, resource compatibility, resource shifts/breaks/outages/delays/busy/called-reservation, and appointment early/late timing. Returns explicit reason categories when nothing is eligible.
3. **Stage B (`ranking.ts` — `rankEligibleTasks`):** Modular `RANKING_RULES` list. Tier 0 urgent (`canAssignUrgency=true`), Tier 1 prolonged wait (`>= 90 min`), Tier 2 `effectiveWait + appointmentBonus`. Deterministic tie-break: earlier check-in → earlier appointment → stable `taskId`.
4. **Explainability (`explain.ts` — `explainDecision`):** Reads only the structured winning/runner-up decision record so the UI can never contradict the algorithm.
5. **ETA Range (`eta.ts` — `calculateEtaRange`):** Rolling mean of last 5 completed tasks (min 3 samples; else configured fallback + `limitedHistory=true` + 40% buffer), finite resource availability, recursive predecessor finish, greedy list simulation across tasks ahead, rounded down/up to 5-minute bounds, returning `RESOURCE_UNAVAILABLE` or `DEPENDENCY_ETA_UNAVAILABLE` instead of inventing numbers.
6. **Smart Routing (`routing.ts` — `recommendPatientOrder`):** Orders a multi-test patient's ready steps by shortest wait to compatible resource, tie-breaking by longer expected duration, then task ID.
7. **Lazy Reconciliation (`reconcile.ts` — `reconcileState`):** Idempotent expiry of 10-min `CALLED` holds, recovery of timed delays/outages, and unlocking of `BLOCKED → READY` dependents.

---

## 3. Code-Tour Checklist (Open These Files Before Your Interview)

- [ ] `src/lib/env.ts` — Zod fail-fast validation, sole `process.env` reader, `DEV_AUTH_STUB` production guard
- [ ] `src/lib/clock/index.ts` — `resolveOperationalNow()` vs `wallClockNow()`, `Asia/Kolkata` formatting
- [ ] `src/lib/engine/policy.ts` — all thresholds + FNV-1a `computePolicyHash()`
- [ ] `src/lib/engine/eligibility.ts`, `ranking.ts`, `eta.ts`, `routing.ts`, `reconcile.ts`, `explain.ts`, `simulator.ts`
- [ ] `prisma/schema.prisma` & `prisma/migrations/20261219191603_init_flowdesk_schema/migration.sql` — partial unique indexes + `trg_event_log_immutable`
- [ ] `src/lib/auth/index.ts` — `requireRole`, `requireUrgencyPermission`, `assertDoctorResourceScope`, `requireDemoReviewerOrManager`
- [ ] `src/server/services/queueService.ts` — `approveAndCallNext()` optimistic concurrency + `DecisionSnapshot`
- [ ] `src/app/api/public/status/route.ts` & `src/lib/security/tokens.ts` — HMAC + rate limit + allowlist
- [ ] `src/app/(app)/queue/page.tsx` — Live Queue + "Why This Patient Next?"
- [ ] `tests/unit/engine.test.ts`, `tests/unit/eta.test.ts`, `tests/integration/queue-workflow.test.ts`, `tests/security/security-matrix.test.ts`

---

## 4. 20 Project-Specific Interview Questions & Grounded Answers

*(Pattern: **Context → Decision → Reason → Trade-off → Evidence**)*

1. **Why isn't FIFO enough here?** Single FIFO ignores resource compatibility, patient exclusivity, multi-step dependencies, appointments, and outages. FlowDesk separates hard eligibility from transparent minute-unit ranking (`src/lib/engine/`).
2. **Difference between Patient, Visit, VisitStep, Dependency, Resource?** Patient = person; Visit = one day's journey (`APPOINTMENT`/`WALK_IN`); VisitStep = individual test/consult; StepDependency = DAG prerequisite; Resource = Doctor or Station with capabilities.
3. **Why eligibility before ranking?** Waiting 2 hours cannot allow an Ultrasound patient into a Blood Test bay or start a Consultation before lab prerequisites finish.
4. **How do Tiers 0, 1, and 2 interact?** Tier 0 = staff urgent (`canAssignUrgency=true`); Tier 1 = `effectiveWait >= 90 min`; Tier 2 = `effectiveWait + 20m` appointment bonus. Tier 0/1 order strictly by effective wait so the bonus never distorts them.
5. **Why doesn't the MANAGER role automatically grant urgency?** Operational leadership is not clinical judgment. Only `DOCTOR` or `MANAGER` explicitly flagged `canAssignUrgency=true` (audited, never self-granted) can mark urgency; `RECEPTIONIST` is always rejected even with a malformed DB flag (`src/lib/auth/index.ts`).
6. **Can a blocked urgent task jump onto an incompatible resource?** No — Tier 0 applies only *after* Stage A eligibility passes (`tests/unit/engine.test.ts` #2).
7. **How is patient exclusivity guaranteed under concurrency?** Both in the engine (`getBusyPatientIds`) AND atomically in PostgreSQL via partial unique index `uq_active_assignment_patient` on `ResourceAssignment`.
8. **How does the 10-minute no-show hold work?** Calling a patient sets `CALLED`, reserves the resource (`RESERVED`), and starts `noShowHoldExpiresAt` using operational time. Before 10m it stays reserved; at `>= 10m`, `reconcileState()` atomically marks `NO_SHOW` and frees the resource.
9. **How is returning no-show fairness handled?** `computeNoShowRetainedCredit()` retains 50% of prior eligible wait, capped at 30 min, measured from the new `lastRequeuedAt` — neither full absence time nor front-of-line.
10. **How do doctor delay and station outage behave?** Status flips to `DELAYED`/`DOWN` with optional `unavailableUntil` (cannot take `DOWN` while `IN_PROGRESS` → `409`). Impacted waiting tasks and compatible alternatives appear in `/resources`; moving a patient always requires audited human approval.
11. **How is ETA computed and when is it unavailable?** Rolling mean (last 5, min 3) → finite resource availability → predecessor finish → greedy list scheduling across tasks ahead → `max(5, ratio * wait)` buffer rounded to 5m bounds. Unknown recovery returns `RESOURCE_UNAVAILABLE`; missing predecessor ETA returns `DEPENDENCY_ETA_UNAVAILABLE` (all E1–E11 pass in `tests/unit/eta.test.ts`).
12. **Why separate `operationalNow` from `wallClockNow`?** So advancing the demo clock (+30m) tests no-show expiry and Tier 1 escalation without expiring auth sessions, reviewer windows, public status tokens, or corrupting audit `recordedAt`.
13. **Why is `reconcile(operationalNow)` lazy and idempotent?** Serverless hosting has no persistent background cron timers. Running reconciliation inside queue reads/mutations is serverless-safe, and repeating it at the same timestamp produces zero transitions (`tests/unit/engine.test.ts` #25).
14. **How do you prevent two receptionists from calling the same patient/resource?** Inside `$transaction`, `updateMany({ where: { id, version } })` checks integer `version`. Zero updated rows throws `409`; PostgreSQL partial unique indexes act as a final atomic backstop (`tests/integration/queue-workflow.test.ts`).
15. **What does `DecisionSnapshot` store?** Top-5 ranked candidates, tiers, score breakdowns, reason codes, policy version, FNV-1a policy hash, and override reason inside append-only `EventLog.metadata`.
16. **How is the public patient status link hardened?** 32-byte random base64url token, stored only as `HMAC-SHA256` with `PUBLIC_TOKEN_PEPPER`, constant-time compare, wall-clock expiry, DB-backed rate limiting, `no-store`/`noindex`/`no-referrer`, generic `404`, and strict non-PII allowlist (`tests/security/security-matrix.test.ts`).
17. **What happened in the FIFO vs FlowDesk comparison?** Both policies processed the identical 500-patient / 1,139-task fixture with identical disruptions (`DOC-03` 45m late, `STN-USG-1` 60m offline). FlowDesk reduced max wait (`142 → 136 min`, `-6m`) but **increased** `>= 90 min` waits (`156 → 201`, `+45`) because the 20m bonus across 70% appointments pushed walk-ins backward in Tier 2 during the >125% morning surge (`docs/simulation-evidence.md`).
18. **How is `Avoidable Idle Minutes` computed?** In `insightsService.ts`, sampling `[08:00, operationalNow]` on a 5-minute grid against real step timestamps, shifts, breaks, and `EventLog` outage/delay intervals — never hardcoded numbers.
19. **What security vulnerabilities remain open?** `npm audit --omit=dev` flagged 7 transitive advisories (`prisma` 6 deps `deepmerge-ts`/`effect`, `next` 15 `postcss`, `zod` v3 `<4.6.6`), all requiring breaking major upgrades deferred intentionally; CSP allows `'unsafe-inline'`; live Clerk OAuth & Neon TLS remain untested until cloud credentials exist.
20. **How did you use AI honestly?** See [`docs/development-process.md`](docs/development-process.md): initial architecture brainstorm with ChatGPT, 5–6 review/rate/refine iterations on the PRD with Claude, implementation/tests/browser QA accelerated with Antigravity, followed by personal manual testing, flagging real CSP/copy/UX issues, driving the light minimal redesign, and reporting only verified outcomes.

---

## 5. Five "Why This Instead of That?" Comparisons

1. **Modular monolith vs microservices** → Lower latency, zero distributed transaction overhead, single repo easy to defend; partition by location only at 5,000+ patients/day.
2. **Pure TS engine vs SQL ranking** → Unit-testable without DB, reusable directly in the in-memory FIFO simulator, avoids duplicating complex DAG/ETA rules in SQL.
3. **Optimistic `version` vs `SELECT FOR UPDATE`** → Serverless-safe, avoids holding row locks across user think time, gives crisp `409` refresh UX.
4. **Polling (12–15s) vs WebSockets** → Works cleanly on Vercel/serverless without stateful socket servers; immediate refetch after mutations keeps UI snappy.
5. **Deterministic rule ETA vs ML prediction** → No real historical hospital dataset exists; ML on fictional data would be meaningless, whereas greedy list simulation is auditable and passes exact vectors E1–E11.

---

## 6. Live-Change Practice (`docs/change-playbook.md`)
Rehearse: (1) Per-test-type priority bonus in `policy.ts` + `ranking.ts`, (2) Doctor lunch break editing UI/API reusing existing `breakStartMinute`/`breakEndMinute`, (3) Staff-set "fasting patient" flag restricted to blood tests.

## 7. Speaking Practice Readiness
Technical implementation & documentation are **`VERIFIED`**. Mark your personal interview readiness complete only after practising the 60-second pitch aloud, tracing `approveAndCallNext()` end-to-end without reading, and walking through one live change from `docs/change-playbook.md`.
