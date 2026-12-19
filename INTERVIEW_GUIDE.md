# FlowDesk — Interview Guide & Candidate Study Handbook

**Status:** `IN PROGRESS` (Phase 0 initialized — updated honestly after every implemented & verified phase)
**Source of Truth for Requirements:** `PRODUCT_PRD .md` (v3.2) & `The-Intelligent-Queue.pdf`

> This guide contains **only** grounded facts about what actually exists in the repository at the current phase. Unbuilt components are clearly marked `PLANNED` so you never claim planned code as completed.

---

## 1. Quick Pitches (Practice Aloud)

### 20-Second Intro (Target Product Framing)
"FlowDesk is an explainable, resource-aware patient-flow orchestrator for diagnostic centres. Instead of one dumb token queue, it tracks patients, multi-step service dependencies, and compatible doctors or machines, recommends who should go next with clear reasons, and gives honest ETA ranges while keeping staff in charge of every approval and urgency decision."

### 60–90-Second Pitch *(update with real verified test numbers after Phase 6)*
- **Problem:** A diagnostic centre (~500 patients/day, 12 doctors, 8 stations, 10 test types) mixes appointments, walk-ins, urgent cases, multi-test dependencies, delays, and outages. A single FIFO list cannot handle capability mismatch, patient exclusivity, or honest ETAs.
- **Approach:** Modular monolith built with Next.js App Router, TypeScript, Prisma/PostgreSQL, Zod, and Vitest. The core is a pure, deterministic TypeScript scheduling engine (`src/lib/engine/`, `PLANNED`) using two-stage decisions: hard eligibility filtering first, then transparent minute-unit priority ranking with anti-starvation and staff-gated urgency.
- **Reliability & Safety:** Transactional approvals with optimistic concurrency (`version`), idempotent lazy reconciliation for serverless safety, dual time domains (operational simulated time vs real wall-clock time), append-only `EventLog` with `DecisionSnapshot`, server-side role/permission checks, and a hardened read-only token page for patients.
- **Honest AI & Ownership Note:** AI tooling assists with accelerating code generation and documentation, while architecture decisions, business rules, tests, security boundaries, and trade-offs are reviewed, verified, and explicitly tracked in `docs/build-status.md` and `docs/decision-log.md`.

---

## 2. Core Mental Model (Study Section)

| Concept | Simple Hinglish | Exact Design Role |
|---|---|---|
| Patient vs Visit vs VisitStep | Patient insaan hai; Visit aaj ki entry hai; VisitStep har alag test/consultation hai. | Multi-test workflows need per-step status and dependencies. |
| Eligibility vs Ranking | Pehle check karo "start kar sakta hai kya?", fir decide karo "pehle kaun?". | Prevents blocked/incompatible tasks from ever winning on wait time. |
| Patient Exclusivity | Ek patient ek waqt par sirf ek room mein ho sakta hai. | No two `CALLED` or `IN_PROGRESS` tasks for the same patient. |
| Resource Compatibility | Free ultrasound room blood test nahi kar sakta. | Match task `testType` capability to available, non-delayed, non-down resource. |
| Operational vs Wall-Clock Time | Demo clock aage badhao to queue badle, par audit log ya login token expire na ho. | `operationalNow()` drives workflow; `wallClockNow()` drives audit, expiry, rate limits. |

---

## 3. Diagrams *(Will update to match exact implemented files/models as phases complete)*

### Planned High-Level Architecture (`PLANNED`)
```mermaid
flowchart LR
  UI["Staff & Manager UI (Next.js)"] --> API["API Route Handlers"]
  PAT["Patient Mobile (/s/token)"] --> PUB["GET /api/public/status"]
  API --> AUTH["Auth + RBAC + Zod + Origin"]
  AUTH --> SVC["Application Services"]
  SVC --> ENG["Pure Engine (src/lib/engine)"]
  SVC --> CLK["Dual Clock"]
  SVC --> DB[("PostgreSQL (Prisma)")]
  PUB --> DB
```

---

## 4. Code-Tour Checklist *(Updated per phase)*
- [ ] Phase 1: `src/lib/env.ts`, `src/lib/clock/index.ts`, `src/lib/engine/policy.ts`, `prisma/schema.prisma`, `prisma/seed.ts`
- [ ] Phase 2: `src/lib/engine/eligibility.ts`, `ranking.ts`, `routing.ts`, `eta.ts`, `explain.ts`, unit tests
- [ ] Phase 3: `src/lib/auth/`, `src/server/services/queueService.ts`, `src/app/api/queue/**`, security tests
- [ ] Phase 4–5: Live Queue UI, "Why This Patient Next?" panel, Chaos Panel, `/s/[token]`, Manager Insights
- [ ] Phase 6: `docs/change-playbook.md` live-change walkthrough

---

## 5. Interview Question Bank *(Expanded with real code references as modules are verified)*

1. **Why isn't FIFO enough for a diagnostic centre?** *(Design — `PLANNED`)*
   - Context: Multi-resource clinic with 10 test types, doctors, stations, dependencies, and disruptions.
   - Decision: Model eligibility + resource fit + multi-step dependencies + fairness tiers.
   - Trade-off: Slightly more complex than a single list, so we keep rules transparent in minutes and store `DecisionSnapshot` on approval.
2. **Why keep the scheduling engine pure?** *(Architecture — `PLANNED`)*
   - Isolating `src/lib/engine/` from React, Prisma, Clerk, `process.env`, and `Date.now()` gives deterministic tests, simple reasoning, and reuse inside the FIFO vs FlowDesk simulator.
3. **Why show an ETA range instead of a single minute?** *(Product — `PLANNED`)*
   - Overruns, doctor delays, and outages immediately invalidate single-minute promises; a deterministic range + limited-history flag + explicit unavailable state sets honest expectations.
4. **How will you prevent double assignment when two receptionists click "Call next"?** *(Concurrency — `PLANNED`)*
   - Inside a Prisma transaction: re-run eligibility, update `VisitStep` and `Resource` with `WHERE id = ? AND version = ?`. Zero updated rows triggers rollback and HTTP 409 so the UI refreshes.
5. **Why separate `canAssignUrgency` from the `MANAGER` role?** *(Security/Safety — `PLANNED`)*
   - Operational management is not clinical judgment. Only `DOCTOR` or `MANAGER` accounts explicitly granted `canAssignUrgency=true` (audited, never self-granted) can mark/remove urgency with a mandatory reason; receptionists never can.

*(20+ full code-grounded Q&As, 5+ "why X instead of Y" comparisons, demo walkthrough script, AI disclosure Q&A, and live-change practice will be completed once the codebase is built and verified.)*

---

## 6. Final Readiness Gate
Currently **`IN PROGRESS`** — implementation starts in Phase 1.
