# FlowDesk — Solution Design

## 1. Problem Understanding
The diagnostic centre does not have one queue problem; it has a **multi-resource scheduling and coordination problem** connecting four moving parts:
1. Patient & visit arrival state (appointments vs walk-ins, early/late adherence, presence).
2. Multi-step service workflow with explicit prerequisite dependencies (e.g., Blood Test + Ultrasound → Doctor Consultation).
3. Resource compatibility & availability (12 doctors with varied shifts; 8 diagnostic stations with overlapping, non-identical capabilities; outages/delays).
4. Explainable human-in-the-loop decision & ETA communication.

## 2. Challenging the Problem Statement
The patient complaint in the assessment PDF (*"I was told it would take 20 minutes"*) exposes a flawed assumption: **a single promised minute breaks immediately** when a test overruns, a doctor arrives late, or equipment goes offline. FlowDesk replaces point promises with deterministic **ETA ranges** that recompute dynamically, and replaces "one queue" with per-resource eligibility filtering and routing.

## 3. Prioritisation & Scope Decisions
- **P0 (built & verified):** Schema + partial unique indexes + capacity check + deterministic 500-visit seed, fail-fast `env.ts`, dual clock, pure engine + E1–E11 + property tests, Clerk/DB-RBAC auth contract + `canAssignUrgency`, transactional approval with optimistic `version` & `DecisionSnapshot`, Live Queue + "Why This Patient Next?", patient/visit/appointment/resource flows.
- **P1 (built & verified):** Chaos Panel + DB-stored simulated clock, Manager Insights ("Avoidable Idle Minutes" root-cause chart), hardened tokenised read-only public status page (`/s/[token]`), security/permission matrix tests, hardcoding scanner, GitHub Actions CI.
- **P2 (bonus built & verified):** Pure deterministic FIFO vs FlowDesk discrete-event simulator (`scripts/run-comparison.ts` + Insights panel).
- **Cut / Deferred:** Playwright browser automation, SSE live streaming (clean polling + immediate post-mutation refresh used instead), dual-resource simultaneous tasks (e.g. doctor + room together), SMS/WhatsApp alerts, ML duration prediction.

## 4. Key Assumptions & Deliberate Simplifications
- **One resource category per test type:** Each service requires either a `STATION` or a `DOCTOR` (never both simultaneously in MVP).
- **Fictional policy defaults:** Early window (`15m`), grace (`15m`), appointment bonus (`20m`), walk-in aging flag (`45m`), prolonged-wait Tier 1 (`90m`), no-show hold (`10m`), retained requeue credit (`50%`, cap `30m`), displacement credit (`5m`, cap `15m`) are fictional product assumptions stored in `src/lib/engine/policy.ts`, not clinical standards.
- **Clinical urgency is strictly human-assigned:** Software never infers urgency from symptoms, notes, demographics, or AI.
- **350 appointments / 150 walk-ins:** Transparent interpretation of the PDF's "~30% walk-in" snapshot.

## 5. Core Business Logic & Fairness Definition
Fairness balances **appointment reliability**, **anti-starvation for walk-ins**, **authoritative urgency**, and **honest displacement credit**:
- **Stage A (Eligibility):** Hard gates only — visit active, patient present, patient not `CALLED`/`IN_PROGRESS` elsewhere, task startable, dependencies complete, resource compatible & available & unreserved, appointment inside early window (unless early-fit approved on otherwise-idle resource).
- **Stage B (Ranking in plain minutes):**
  - **Tier 0:** Staff-designated urgent (`canAssignUrgency=true`). Ordered by longest effective wait.
  - **Tier 1:** Prolonged wait (`effectiveWait >= 90 min`). Ordered by longest effective wait.
  - **Tier 2:** `effectiveWait + appointmentBonus` (`+20 min` only while inside appointment window).
  - **Deterministic tie-breakers:** earlier check-in → earlier appointment → stable task ID.

## 6. Alternatives Considered & Trade-Offs

| Decision | Chosen | Alternative | Trade-Off |
|---|---|---|---|
| Architecture | Modular monolith + pure TS engine | Microservice | Faster, zero RPC overhead, deterministic tests; needs partitioning at multi-clinic scale |
| Scheduling | Tiered minute-unit rules | Black-box weighted score / ML | Easy to explain & audit; heuristic thresholds need tuning (proven by our FIFO comparison!) |
| Concurrency | Optimistic `version` + partial unique indexes | Pessimistic row locks | Serverless-safe & low lock contention; emits 409 retries under heavy race |
| Time expiry | Lazy idempotent `reconcile(operationalNow)` | Background cron workers | Works on serverless with zero daemons; updates materialize on next read/mutation |
| Live updates | Polling (12–15s) + mutation refresh | WebSockets / SSE | Zero stateful socket infra; slight delay if another user mutates between polls |
