# FlowDesk — Assessment Reflection

*(Answers the five mandatory reflection questions from `The-Intelligent-Queue.pdf`, page 8.)*

## 1. What was the hardest problem you encountered?
Two connected problems stood out:
1. **Balancing fairness, urgency, and honest ETA communication.** Our first capacity check revealed an overloaded station ratio (`155%`) that had to be recalibrated down to `90.7%` (with a `127%` morning peak) before simulation metrics became meaningful. Even then, our live FIFO vs FlowDesk comparison produced a nuanced trade-off: FlowDesk reduced **maximum wait** (`142 → 136 min`) yet **increased** waits `>= 90 min` (`156 → 201`) because a `+20 min` appointment bonus across 70% of visits temporarily pushed walk-ins backward in Tier 2 during the morning surge. Reporting that honestly mattered far more than cherry-picking a rosy chart.
2. **Preventing race conditions and clock leakage in a serverless-compatible architecture.** Separating `operationalNow()` (simulated in demo mode) from `wallClockNow()` (always real UTC for audit `recordedAt`, token expiry, reviewer expiry, and rate limits) — while backing optimistic `version` checks with PostgreSQL partial unique indexes — required careful boundary discipline across every service.

## 2. What did you intentionally leave out?
- Automated clinical triage, diagnosis, medical images, or result storage (explicitly out of scope).
- SMS/WhatsApp patient notifications, billing, insurance, and multi-tenant clinic administration.
- Dual-resource simultaneous scheduling (requiring a specific doctor AND a specific diagnostic station at the exact same minute).
- Machine-learning duration forecasting and LLM-based queue selection (deterministic transparent rules fit this assessment better).
- Live WebSockets/SSE streaming (clean polling + instant post-mutation refresh avoided stateful infra).
- Playwright end-to-end tests (prioritized Vitest unit/ETA/integration/security coverage first).

## 3. Where could your solution fail?
- **Cold or noisy duration history:** Until at least 3 samples exist for a test type, ETAs rely on configured defaults with a wider 40% limited-history buffer.
- **Unmodeled future arrivals & urgent insertions:** `calculateEtaRange` simulates tasks currently ahead, not unpredictable walk-in bursts or sudden emergencies arriving 5 minutes later.
- **Excessive manager overrides:** Frequent manual overrides bypass fairness guarantees (mitigated by mandatory logged reasons and `DecisionSnapshot` audits, not eliminated).
- **Avoidable idle sampling granularity:** Manager Insights samples stored timestamps on a 5-minute grid, so micro-gaps shorter than 5 minutes are smoothed out.
- **Static heuristic tuning:** As the FIFO comparison proved, a fixed `20 min` bonus under heavy morning contention shifts prolonged-wait counts upward.
- **External auth/cloud gaps:** Live Clerk OAuth and Neon TLS deployment paths require external credentials not provisioned during local assessment testing.

## 4. What would you improve with another week?
1. Make `PolicyConfig` manager-editable in the UI with audited version diffs and "what-if" replay using the pure simulator so managers can tune `appointmentBonusMinutes` before applying it.
2. Add Playwright E2E smoke tests covering the full reception → urgent → delay → public status flow.
3. Add real Clerk invitation setup + Neon branching deployment preview + automated `gitleaks` run inside CI.
4. Support dual-resource tasks, planned doctor shifts/breaks editing, and opt-in SMS/WhatsApp status alerts (with explicit consent and retention controls).
5. Introduce a dedicated per-minute `ResourceStateInterval` audit table so Avoidable Idle Minutes has exact second-level precision instead of 5-minute bucket sampling.

## 5. How would your approach change if the centre served 5,000 patients per day across multiple locations?
- **Tenant & location partitioning:** Add `clinicId` / `locationId` scoping across all tables, indexes, and queue queries so one busy branch never contends with another.
- **Decoupled workers & caching:** Move queue recommendation recomputation and analytics rollups off the request path into event-driven workers backed by durable queues and materialized views / read replicas.
- **Shared Redis / Upstash layer:** Replace the PostgreSQL `RateLimitBucket` table with low-latency distributed rate limiting and short-lived snapshot caching (keeping PostgreSQL as the transactional source of truth for approvals).
- **Real operational clock only:** Remove demo clock/chaos paths completely in production builds, and rely on true distributed clocks + structured observability (OpenTelemetry traces, SLO alerts on p95 approval latency and 409 conflict rate).
- **Formal security & regulatory posture:** Conduct independent penetration testing, HIPAA/DISHA/DPDP compliance design review, encryption key rotation via KMS, RBAC/SCIM provisioning, and automated backup restore drills.
