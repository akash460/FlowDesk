# FlowDesk — The Intelligent Queue
## Product Requirements Document, System Architecture, Security Baseline & Agent Execution Playbook

**Document type:** Product and engineering source of truth (single consolidated document)
**Product working name:** FlowDesk
**Assessment name:** The Intelligent Queue
**Version:** 3.2 — interview-readiness edition (supersedes v3.1 and earlier drafts)
**Status:** Build specification
**Audience:** Candidate engineer, Antigravity coding agent, HR/client reviewer
**Primary assessment source:** `The-Intelligent-Queue.pdf` (11 pages)
**Repository location:** `/PRODUCT_PRD.md`
**Recommended delivery constraint:** approximately 8 hours of active implementation inside the 72-hour submission window; prioritise a complete, verified core over optional breadth

> **Important:** This document defines what to build and how to evaluate it. It is not a claim that the product has already been built. The coding agent must read this file and the original assessment PDF before implementation. The assessment PDF remains the source for mandatory submission requirements. This PRD defines the product approach, explicit assumptions, priorities, security baseline and acceptance criteria. Do not invent results, screenshots, test outcomes, deployment links or measured impact.
>
> **Honest-claims rule:** use sound engineering and security practices, but never claim the application is "production ready", "secure" or "compliant". State which controls were implemented and which checks were actually run; disclose that no independent penetration test or regulatory certification has been performed. Fictional data only.

---

# 0. Instructions for the Coding Agent

Act as a **Senior Product Engineer, System Architect, Full-Stack Engineer, Security-minded Backend Engineer and Senior QA Engineer**. Own the implementation end to end, but keep the candidate informed so they can understand and explain all material decisions.

Before changing code:

1. Read this entire `PRODUCT_PRD.md`.
2. Read all 11 pages of `The-Intelligent-Queue.pdf`.
3. Inspect the current repository, installed package versions and available environment configuration.
4. Create `docs/implementation-plan.md` and `docs/build-status.md`.
5. Identify any conflict between the assessment and this PRD. The assessment governs mandatory scope; document rather than silently hide any conflict.
6. Do not ask for approval for minor reversible decisions. Make a safe, documented assumption and continue. Ask only when a missing credential, external account action or irreversible operation blocks progress.

During implementation:

- Work in small, testable vertical slices: database → domain rule → API/service → UI → test.
- Build the scheduling engine and its tests before visual polish.
- Keep the queue engine independent of React, API handlers, Prisma, Clerk and environment variables.
- Use the core stack in Section 12 unless a genuine compatibility issue requires a documented change.
- Maintain the requirement checklist in `docs/build-status.md`.
- Run actual checks. Never report a command as passed if it was not run.
- Never fabricate patient data, simulation results, test counts, performance claims or deployment URLs.
- Do not claim zero bugs, security guarantees or production readiness.
- Keep the candidate able to explain the algorithm, data model, security decisions, trade-offs and tests. Do not merely generate code and leave the candidate unable to describe it.
- Apply the **Explain-as-you-build system in Section 27** from the first implementation phase. Maintain the root `INTERVIEW_GUIDE.md`, `docs/learning-notes.md` and `docs/decision-log.md` alongside the application.
- Every explanation must be grounded in the actual repository. Clearly label design intent, implemented behaviour, partially implemented behaviour and unverified behaviour. Never describe planned code as completed.
- Teach in simple Hinglish for understanding, then provide a natural, interview-ready English explanation the candidate can practise. Avoid jargon unless it is defined in plain language.

At the end of each meaningful phase, report: what changed, files affected, how to run it, commands actually run, test results, known issues, a short candidate learning briefing, likely interview follow-up questions and a suggested Git commit message. Follow Section 20 for all Git operations; use the `main` branch and make genuine commits only after verified milestones.

---

# 1. Product Vision and Positioning

## 1.1 Product name

**FlowDesk — The Intelligent Queue.** Use "FlowDesk" as the working product brand while retaining "The Intelligent Queue" as the assessment title. Do not imply that FlowDesk is an existing commercial company or deployed product.

## 1.2 One-line product definition

**FlowDesk is an explainable, resource-aware patient-flow orchestrator that recommends which eligible patient should receive which available service next, and explains why.**

## 1.3 Product thesis

This is not a digital token queue. It is a patient-flow coordination system connecting four moving parts:

1. **Patient and visit:** who has arrived, what they need, and whether they are present and ready.
2. **Service workflow:** which test or consultation step is next and what it depends on.
3. **Resources:** which doctor and diagnostic station can provide the service now.
4. **Decision and explanation:** who should be recommended next, why, and what a staff member can approve or override.

## 1.4 The problem reframed

The centre does not have one queue problem. It has a multi-resource scheduling and coordination problem:

- A patient may need several services in a dependency order, and can only be in one place at a time.
- A free station may not be compatible with the next waiting test.
- A doctor may be delayed while another resource is idle.
- A machine outage can block a subset of work.
- Appointments, walk-ins and staff-designated urgent cases compete for limited capacity.
- A patient may wait without knowing their next step or a realistic time range.
- Managers may see idle resources and long queues without knowing whether the cause is routing, capability mismatch, dependencies, an absent patient or an outage.

## 1.5 Product promise

FlowDesk makes patient flow **visible, explainable and recoverable**. It does not promise an exact turn time. It provides an operational recommendation, a reason, an estimated time range and a clear next step.

## 1.6 Product principles

- **Eligibility before ranking:** a task that cannot safely or operationally start must not be selected.
- **Resource fit before queue position:** match the work to a compatible available resource.
- **Patient exclusivity:** a patient is a constrained resource; never two active tasks at once.
- **Explainability over a black-box score:** every recommendation includes tier, score components, reason codes and a plain-language explanation derived from the real decision.
- **Fairness with anti-starvation:** waiting time matters; ordinary walk-ins must not wait forever because newer appointments keep arriving.
- **Human accountability:** system recommends; authorised staff approve, reassign or override. Clinical urgency is assigned by authorised staff only.
- **No false promises:** show an ETA range with uncertainty, not a guaranteed minute.
- **Evidence over claims:** metrics shown to reviewers are computed from stored demo data or recorded simulation runs.
- **Nothing hardcoded:** configuration, policy and data come from validated config and the database (Section 17).
- **Small, complete product:** a working core with tested rules beats many unfinished screens.

---

# 2. Assessment Context and Required Outcome

## 2.1 Illustrative operating snapshot from the assessment

| Item | Assessment figure |
|---|---:|
| Daily patients | Approximately 500 |
| Doctors | 12 |
| Diagnostic stations | 8 |
| Test types | 10 |
| Operating window | 12 hours |
| Walk-in share | Approximately 30% |

These figures are illustrative inputs for designing and demonstrating the assignment, not actual operating data from a real centre.

## 2.2 Assessment expectations

The application should demonstrate: functional frontend; working backend; persistent data storage; meaningful business logic; realistic fictional sample data; a way to demonstrate how the system responds to changing situations; tests for the most important business rules; source repository and setup instructions; solution-design explanation; architecture and database design; a 3–5 minute screen recording; and a reflection on challenges, omissions, failure modes, future improvement and scaling.

The assessment values problem understanding (20%), solution design (20%), technical implementation (20%), product thinking and UX (15%), reliability and edge cases (15%) and code quality and testing (10%). A visually impressive interface with weak underlying logic is not sufficient.

## 2.3 MVP outcome

One working diagnostic-centre operations application, backed by PostgreSQL, demonstrating a full patient-service workflow and an explainable queue engine. Use a deterministic fictional dataset and repeatable operational simulations. Keep the application small enough to build, test and explain within the available window.

## 2.4 Challenging the problem statement (include in solution-design.md)

The assessment's patient quote ("I was told it would take 20 minutes") exposes a flawed premise: a single promised number is wrong the moment a procedure overruns or a resource goes down. FlowDesk therefore replaces point promises with ETA ranges that update live, and replaces "one queue" with per-resource eligibility and routing.

## 2.5 Non-goals for this assessment

Do not build a production hospital information system. Do not implement: diagnosis, medical advice, automated clinical triage or treatment recommendations; electronic health records, medical images or clinical report storage; billing, insurance, pharmacy or result interpretation; SMS/WhatsApp integrations; native mobile apps; multi-tenant enterprise infrastructure or microservices; machine-learning prediction or LLM-based patient selection; production compliance certification claims; real patient data. These may be documented as future opportunities, not unfinished placeholders.

---

# 3. Differentiated Product Approach

Differentiation comes from a coherent product model, a working decision engine, realistic disruptions and evidence-backed demonstration, not from claiming that no one else builds similar screens.

## 3.1 Signature feature: "Why This Patient Next?"

Whenever FlowDesk recommends a patient for a resource, show an explanation panel with: patient reference (demo code in shared views); service/test; compatible resource selected; eligibility checks passed; priority tier and score components; reason codes and a short explanation generated from the actual decision result; and, where useful, why the next candidate ranked lower.

The explanation must be derived from the same structured result used by the selection engine. Never hardcode a reason that may contradict the algorithm.

## 3.2 Chaos Panel — controlled operational simulation

A manager-only operational panel with a restricted demo-reviewer view and repeatable scenario triggers: add a burst of 15 walk-in arrivals; mark an eligible patient urgent (only by a user with the explicit `canAssignUrgency` permission and a mandatory reason); delay a doctor by 45 minutes; take a station offline for 60 minutes; simulate a test overrun (planned 15 minutes, actual 40); simulate a called patient not responding then returning; reset to a known baseline.

Every action must affect actual demo data and update recommendations, ETAs and activity history. No visual-only buttons. All Chaos Panel and simulation endpoints exist only when `DEMO_MODE=true`; access is limited to Managers and explicitly provisioned `demoReviewer` accounts within the demo scope (Section 4.4 and Section 17).

## 3.3 Simulated clock

A controlled demo clock to move through a fictional operating day faster than real time.

- Initial simulated day starts at 08:00 in `Asia/Kolkata`.
- Controlled increments (+5, +15, +30 minutes) and reset.
- Maintain two distinct time domains. **Operational time** is real server time in normal mode and simulated time in demo mode; it drives appointments, arrivals/check-ins, eligible waits, calls, service start/completion, delays, outages, no-show holds and ETAs. **Wall-clock time** is always real server time; it drives audit recording, record creation/update metadata, session and token expiry, access expiry and rate limiting.
- Expose `operationalNow()` and `wallClockNow()` through a small clock module. The pure engine receives an explicit operational `now`; it never reads either clock itself. Security and audit code use wall-clock time only.
- Simulated clock state is stored in the database (`SimulationState`: mode, simulated time, run id), never in server memory (serverless-safe).
- The same operational time is used consistently for all time-dependent business rules. Demo UI timestamps show a visible `SIMULATED` badge.
- Normal mode uses real operational time; demo mode uses simulated operational time.
- Demo data is isolated; a reset removes only rows tagged with the demo `simulationRunId`. Advancing simulated time must never expire a public token, reviewer access or session.

## 3.4 Patient live status page (token-based, public)

A patient opens a QR/link without an account and sees: their opaque visit reference; current status (waiting / called / in progress / completed / blocked); estimated waiting-time range clearly labelled as an estimate; the next required step with plain direction ("Go to Ultrasound, Room 3 now" or "Please wait here, Blood Test is next"); and last-updated time.

Security requirements are in Section 17.4. The page must not expose name, phone, date of birth, urgency reason, diagnosis, results, staff notes or any other patient's position. It is read-only. Token expiry is based on wall-clock time, not the simulated operating clock. Build the token endpoint and one simple mobile-first page after the core engine; do not let it delay the mandatory queue and tests.

## 3.5 Smart routing for multi-test patients

When one patient has several eligible tasks, recommend the order that minimises their total expected visit time:

- Prefer the task whose compatible resource is free now or has the shorter current queue.
- Tie-break: longer expected duration first, then stable task ID.
- Reception can override with a logged reason.
- The patient page and the reception view show an explicit next-step instruction.

This directly answers the assessment's "should I wait here or go somewhere else?" complaint.

## 3.6 Manager bottleneck dashboard and "Avoidable idle minutes"

Show queue demand alongside resource availability and utilisation. Surface rule-based explanations tied to observed records, such as: a compatible station is idle while eligible tasks wait; the queue is blocked because a predecessor test is incomplete; waiting tasks need a capability that is currently unavailable; a doctor delay is affecting assigned consultations.

Headline metric, answering the manager's question ("why are waits increasing while some resources look idle?"):

> **Avoidable idle minutes** = minutes a resource was idle (available, on shift) while at least one task it could perform was eligible and waiting.

Break non-avoidable cases into root-cause categories shown as a stacked bar per resource: capability mismatch; dependency blocked; patient not present or already in another test; resource down or delayed; no demand. Dashboard headline reads "X resource-minutes were idle while compatible patients waited." A routing-related percentage may be shown only when its numerator and denominator are explicitly defined and computed from event data. Computed only from recorded events, never hardcoded. Suggestions are rule-based, not predictive AI.

## 3.7 Human-in-the-loop approval and auditable decisions

The engine returns a recommendation. The receptionist approves "Call next". A manager override requires a reason. Record: recommended task and resource; approved or overridden action; acting staff member; timestamp; override reason; previous and new assignment/status.

When "Call next" is approved, persist a **DecisionSnapshot** inside the `EventLog` entry: the top 5 ranked candidates with tier, score components, reason codes and the policy version/config hash. The Activity Log can then show "why was this patient called at 09:12" long after queue state changed.

Never silently reassign a patient from one doctor/station to another.

## 3.8 FIFO vs FlowDesk simulation comparison (bonus)

Specified in Section 10. Built only after the core application, engine and tests are complete.

---

# 4. Users, Roles and Permissions

## 4.1 Receptionist

Can: search/create fictional patients; create a visit (appointment or walk-in); add required services; check patients in; view eligible queues and patient status; approve the recommended next patient and call them; record no-show after the hold; requeue a returning patient; request a reassignment; use the "early fit" action under its rule; regenerate a patient status link.

Cannot by default: assign clinical urgency; change roles; bypass resource compatibility or dependencies; perform a manager override; use simulation endpoints.

## 4.2 Doctor

Can: view their own assigned consultation queue; view the workflow of their assigned patients only; start and complete their assigned consultations; update their own availability if configured.

Cannot: see other doctors' queues or unrelated operational data.

## 4.3 Manager

Can: view the operational dashboard and analytics; manage doctor and station availability; record doctor delays and station outages; approve reassignment and operational overrides; edit policy configuration (audited); use Chaos Panel and simulated clock in demo mode; view activity history and decision snapshots; review the FIFO comparison if implemented; grant or revoke the explicit urgency permission for another eligible staff user through an audited action.

A manager does **not** automatically have permission to assign clinical urgency. That permission is controlled separately by `StaffUser.canAssignUrgency` (Section 4.4).

## 4.4 Authentication and authorisation (final rules)

- Staff authentication is **Clerk**. Maintain a database `StaffUser` row mapped to the Clerk user ID and role.
- **Deny by default:** middleware protects every route except an explicit public allowlist: `/`, `/s/[token]`, `/api/public/status`, `/api/health`, `/api/ready`, and the minimum Clerk authentication callback routes required by the installed Clerk integration.
- Every route handler and server action begins with `requireRole(allowedRoles)` or a more specific permission guard. The role is loaded from the database `StaffUser` row, never from the browser, request body, header or only a JWT claim. Missing user row means 403. A user with `active=false` or expired access is rejected even with a valid Clerk session.
- Perform **object-level** checks, not only role checks (for example a doctor may act only on their own assigned tasks).
- Hiding a button in the UI is not authorisation.
- Every mutation records the actor in `EventLog`.
- **Explicit urgency permission:** add `StaffUser.canAssignUrgency` (boolean, default `false`). It is honoured only for users whose role is `DOCTOR` or `MANAGER`. A receptionist cannot receive or exercise this permission. `requireUrgencyPermission()` checks, from the database, that the user is active, access has not expired, the role is `DOCTOR` or `MANAGER`, and `canAssignUrgency=true`. An urgency reason is mandatory; actor, reason and operational timestamp are recorded. A manager without this flag retains ordinary manager permissions but cannot mark or remove urgency.
- The `canAssignUrgency` flag may be changed only by an audited Manager action affecting another eligible user; a user cannot grant the permission to themselves. Log the actor, target user and old/new values. Seed one manager with the permission, one manager without it, and one doctor with it for the fictional demo.
- **Temporary reviewer access:** use Clerk invitations or magic-link/email-code sign-in. Never send a password in email/chat or commit credentials. Add `StaffUser.accessExpiresAt` (wall-clock) and `StaffUser.demoReviewer` (boolean). The reviewer access defaults to 14 days and is configurable. Provision the staff row on first sign-in from trusted invitation metadata; an unprovisioned user receives 403.
- When `DEMO_MODE=true`, a `demoReviewer` may access the designated receptionist, doctor and manager demonstration screens against demo-tagged records only, through a separate `requireDemoReviewer()` guard. This is a restricted review scope, not a role switcher and not a general authorisation bypass. Any sensitive action still requires its normal permission; urgency requires `canAssignUrgency=true` and a reason. When `DEMO_MODE=false`, `demoReviewer` grants no additional permissions.
- `requireRole`, `requireUrgencyPermission` and `requireDemoReviewer` reject users whose `accessExpiresAt` has passed or whose `active` flag is false.
- Revoke or deactivate reviewer access after the review window and document the procedure in `docs/operations.md`. If a fallback password-based account is unavoidable, share it only through a password-manager one-time link with expiry and view limit, separately from the account identifier, then rotate it after review. If secure sharing is unavailable, use the recorded demo and screenshots rather than sending credentials.
- A development-only auth stub is permitted solely when `NODE_ENV=development` AND `DEV_AUTH_STUB=true`. Startup validation must reject this combination in any production build/deployment. No auth bypass or role switcher may exist in a deployed build.
- If Clerk setup threatens the time budget, cap initial integration work at 45 minutes, document any limitation honestly, and do not replace it with an insecure shortcut in a deployed build.

---

# 5. Main Product Modules and Screens

## 5.1 Operations overview

Live values computed from database records: patients/visits today; waiting and ready tasks; patients called/in progress; completed services; urgent tasks; no-shows and cancellations; average and longest current wait; doctor and station availability; open disruptions and alerts; queue count by test type. Include a compact activity stream and a link to the highest-impact bottleneck. Never hardcode dashboard metrics.

## 5.2 Reception / Live Queue screen (highest visual priority)

Show: patient/visit code; visit type; requested service; eligible wait duration; appointment context; priority tier; current status; compatible resource options; ETA range; "Why this position?" explanation; next-step instruction for multi-test patients; primary action "Approve and call next". Filters: service/test, status, priority, visit type, doctor/station, prolonged-wait flag. If a recommendation is stale (conflict on approval), refresh it and tell the user clearly.

## 5.3 Patient and visit management

Create/search a patient (fictional details); create a visit for the operating day; choose appointment or walk-in; add one or multiple services; define dependencies; check in; display visit/task state; regenerate/revoke the patient status link.

## 5.4 Appointments

Create/update/cancel appointments; show scheduled time, check-in time and lateness state; apply the early window and grace rules in Section 6.3. A late appointment must not automatically jump the queue.

## 5.5 Doctors and stations

List availability, shift and capability; set doctor delay and expected return; set station outage and expected recovery; view affected tasks and suggested compatible resources; require authorised approval for reassignment.

## 5.6 Patient live status

Responsive read-only token page (Section 3.4).

## 5.7 Manager Insights

Queue demand, compatible idle resources, occupancy, blocked reasons, downtime, avoidable idle minutes with root causes (Section 3.6), and rule-based suggestions.

## 5.8 Chaos Panel and simulation controls

Named scenario buttons and the simulated clock. Each scenario is repeatable, visibly changes real demo state and leaves a trace in the event log.

## 5.9 Analytics

A small reliable set: mean/median wait by service; maximum wait; actual vs configured service duration; completed tasks in the simulated day; queue depth over time; doctor/station busy and idle time; outage/delay impact; no-show count. Every metric definition is documented (Section 18). Never compare to a baseline unless that baseline run was actually recorded.

---

# 6. Core Scheduling Engine

The highest-priority technical component. Implement as pure, deterministic TypeScript under `src/lib/engine/`. It must not import React, Prisma, database clients, Clerk, Next.js APIs, `process.env` or read the system clock.

## 6.1 Two-stage decision model

### Stage A — Eligibility filtering

A task is eligible for a resource only if all hold:

- The visit is checked in and active.
- The patient is present and has **no other task in `CALLED` or `IN_PROGRESS`** (patient exclusivity).
- The task is in a startable state (not assigned, in progress, completed, cancelled, no-show).
- All dependencies are complete.
- The resource is compatible (supports the test) and available (on shift, not delayed, not down, not busy, and not reserved by another active `CALLED` task).
- Appointment and late-arrival rules are satisfied.
- No conflicting active assignment exists.
- Task and resource remain available when the assignment transaction commits (Section 6.9).

If no task is eligible, return an explicit no-eligible-task result with reason categories (station down, doctor delayed, dependency pending, appointment not due, patient busy elsewhere), never a fake next patient.

### Stage B — Tiered priority ranking among eligible tasks

Transparent tiers, no opaque score. Score unit is **minutes**.

1. **Tier 0 — Authorised urgent:** staff-designated urgent tasks, resource-compatible and eligible. Ordered by longest eligible wait.
2. **Tier 1 — Prolonged wait:** `effectiveWait >= 90 minutes` (configurable). Ordered by longest `effectiveWait`.
3. **Tier 2 — Everyone else:** ordered by `score = effectiveWait + appointmentBonus`, where `appointmentBonus = 20` only while a checked-in appointment is inside its service window. An on-time appointment therefore counts as 20 extra minutes of waiting, not an unlimited right to overtake.
4. **Tie-breakers (deterministic):** earlier check-in; earlier appointment time; stable task ID.

Walk-in aging flag at 45 minutes is a visual/alert marker; the aging effect itself comes from `effectiveWait` growing in the score.

Every decision returns: tier, score components, reason codes, the ranked candidate list (for the DecisionSnapshot) and an explanation built from those fields.

## 6.2 Definitions and default policy

- `effectiveWait` = time since the task became eligible + retained requeue credit + approved displacement credit.
- Late arrival is not a negative score: after grace the appointment converts to walk-in treatment from the actual re-check-in time (avoids double-penalising).
- Dependency completion is a hard eligibility gate, not a score bonus.

| Setting | Initial demo default |
|---|---:|
| Early appointment window | 15 minutes before slot |
| Appointment grace after slot | 15 minutes |
| Appointment bonus | 20 minutes-equivalent |
| Walk-in aging flag | 45 minutes eligible wait |
| Prolonged-wait escalation (Tier 1) | 90 minutes eligible wait |
| No-show response hold | 10 minutes after call |
| Returning no-show retained credit | 50% of prior eligible wait, capped at 30 minutes |
| Displacement fairness credit | 5 minutes per confirmed urgent displacement, capped at 15 minutes |
| Rolling duration window | last 5 completed tasks, minimum 3 samples |
| ETA minimum buffer | 5 minutes |
| ETA buffer ratio | 0.25 of expected wait |
| ETA limited-history buffer ratio | 0.40 of expected wait |
| ETA rounding increment | 5 minutes |
| ETA minimum remaining duration for an active task | 5 minutes |

These values are product assumptions for the fictional demo, not clinical standards or validated operating policy.

**Policy as configuration:** all values live in `src/lib/engine/policy.ts` as a typed, Zod-validated object with a `policyVersion`, with optional manager-editable overrides from a `PolicyConfig` database table (audited). The engine receives the policy as an argument. Ranking is built from an ordered list of small rule functions (tier rule, aging rule, appointment rule, tie-breakers) so adding a rule is a localised change plus one test. Tests prove that changing a policy value changes behaviour.

## 6.3 Appointment and arrival rules

- **Early arrival:** arriving more than 15 minutes before the appointment does not jump the queue. The appointment becomes normally eligible inside its early window. An authorised receptionist may use an "early fit" action only when a compatible resource would otherwise stay idle **and** no Tier 0/Tier 1 task or due appointment for that resource would be displaced. Log this action.
- **On-time arrival:** a checked-in appointment inside its service window receives the appointment bonus.
- **Late arrival:** if check-in is more than 15 minutes after the slot, mark the appointment late and rank it as a walk-in from the actual re-check-in time unless reception rebooks. Do not use the missed scheduled time as waiting credit.
- **Cancellation:** remove tasks from active selection and preserve the cancellation event.

## 6.4 Urgent insertion

- Only a user passing `requireUrgencyPermission()` may assign or remove urgency. The permission is explicit (`StaffUser.canAssignUrgency=true`) and is allowed only for `DOCTOR` or `MANAGER` roles; it is not implied by role. A mandatory reason, actor ID, operational timestamp and wall-clock audit timestamp are recorded.
- A manager without `canAssignUrgency` cannot assign urgency. A receptionist can never assign urgency, even if a malformed record attempts to set the flag.
- Urgency outranks non-urgent tasks only when the urgent task is eligible for the same compatible resource.
- A blocked urgent task cannot use an incompatible or unavailable resource.
- Recompute affected recommendations and ETA ranges.
- Displaced patients keep their waiting history and receive the capped displacement credit only on an actual confirmed displacement.
- The application never infers urgency from symptoms, demographics, AI or patient text.

## 6.5 No-show and return policy

- The 10-minute no-show hold starts only after the patient is actually called and is measured using operational time.
- A `CALLED` task reserves its selected resource during this 10-minute response window. The same resource must not be assigned another task while the called task remains active. The patient is also exclusive: they cannot have another task in `CALLED` or `IN_PROGRESS`.
- If the patient arrives within the hold, staff may start the service; the resource remains reserved until the service starts or the call is cancelled through an audited action.
- If the hold expires, `reconcile(now)` marks the task `NO_SHOW` and releases the resource reservation atomically. The next recommendation is then recalculated. Never allocate the resource twice during the transition.
- If the patient returns later, reception requeues the task. Preserve original check-in and no-show history; set a new requeue timestamp; add the retained partial credit (not full absence time, not front of line). Record who requeued and why.

## 6.6 Resource matching and reassignment

**Resource model simplification (documented assumption):** each test type requires exactly one resource category, either a station (lab/imaging tests) or a doctor (consultation). No test needs a doctor and a station simultaneously in the MVP. Dual-resource tasks are listed as future work in `docs/solution-design.md`.

- A resource is not available merely because it is idle; it must be compatible.
- Doctor delayed: list affected tasks and compatible available doctors; recommend reassignment; authorised staff approve.
- Station down: stop new allocations until recovery; suggest a compatible reroute needing approval; if none exists keep tasks waiting/blocked and recompute ETA.
- Never silently reassign a patient or release a resource while service is in progress.

## 6.7 Multi-test patient routing

See Section 3.5. The engine exposes a pure `recommendPatientOrder(patientTasks, resourceStates, now, policy)` used by reception and the patient status page.

## 6.8 Procedure overrun and duration learning

- The resource stays occupied until actual completion or an audited interruption.
- Configured expected duration is the fallback; use a rolling observed duration (last 5 completed tasks of that test type, minimum 3) for ETA only.
- Never use rolling duration to decide clinical urgency or skip eligibility rules. Show when an estimate is based on a small sample.

## 6.9 Pure engine contract and transactional approval

Conceptual API (names may change, separation must not):

- `getEligibleTasks(resource, tasks, now, policy)`
- `pickNext(resource, eligibleTasks, now, policy)` returning decision + ranked candidates
- `explainDecision(decision)`
- `recommendPatientOrder(patientTasks, resourceStates, now, policy)`
- `calculateEtaRange(task, queue, resources, now, durationStats, policy)`

Inject `now` and `policy`; never read the clock or env inside the engine.

**Transactional approval with optimistic concurrency:** `VisitStep` and `Resource` carry an integer `version`. The approval transaction reads task and resource, re-runs eligibility, then updates with `WHERE id = ? AND version = ?`. If zero rows update, return HTTP 409 and the UI refreshes the recommendation. This prevents stale UI recommendations and double assignment.

## 6.10 Lazy time reconciliation (serverless-safe)

The app targets Vercel; there are no long-running timers. Time-based transitions (no-show hold expiry, outage recovery, doctor-delay end, prolonged-wait flag) are evaluated lazily by an idempotent `reconcile(operationalNow)` application service that runs inside a transaction on every queue read and every mutation. It uses operational time for business transitions and wall-clock time only for audit recording. Running it twice at the same operational time changes nothing the second time.

---

# 7. Patient Workflow and State Model

## 7.1 Visit lifecycle

`REGISTERED → CHECKED_IN → IN_PROGRESS → COMPLETED`; alternative terminal state `CANCELLED`.

## 7.2 Service task lifecycle

`BLOCKED → WAITING/READY → CALLED → IN_PROGRESS → COMPLETED`; alternative states `NO_SHOW`, `CANCELLED`, and `SKIPPED` only with an explicit operational reason.

- A task stays `BLOCKED` while prerequisites are incomplete.
- A task becomes eligible only after check-in, dependency completion, patient availability and resource compatibility checks.
- `CALLED` starts the 10-minute operational-time no-show hold and reserves the selected resource. Expiry releases that reservation atomically and records `NO_SHOW`.
- `IN_PROGRESS` occupies its resource until actual completion or an audited interruption.
- Completed/cancelled tasks cannot be reselected.
- Invalid transitions return a clear 409/422 response.

## 7.3 Multiple-test visit

Example: Blood Test, Ultrasound, Consultation (requires both). Blood Test and Ultrasound are both eligible at the same time, but because the patient is one person the engine and reception call them **one after the other** in the order chosen by smart routing (Section 3.5). Consultation stays blocked until both complete. The patient sees a simple next-step instruction without any medical result.

---

# 8. ETA Range and Patient Communication

## 8.1 Why a range

A fixed "your turn is in 20 minutes" becomes false when a procedure overruns, a doctor is late or equipment fails. FlowDesk shows a deterministic, explainable estimated range such as "about 35–50 minutes". It is an operational estimate, not a guarantee or clinical promise.

## 8.2 ETA inputs

- Eligible tasks ahead for compatible resources, ranked by the same comparator as the queue engine.
- Configured or rolling observed service durations.
- Current resource occupancy and estimated remaining duration.
- Doctor/station shifts, known delays and known outage recovery times.
- Test dependencies and the patient's earlier-routed tasks.
- Appointment constraints and the current operational time.

## 8.3 Deterministic ETA policy

All calculations use operational minutes and the injected operational `now`. Add these values to the validated policy module:

| Setting | Default |
|---|---:|
| `etaMinBufferMinutes` | 5 |
| `etaBufferRatio` | 0.25 |
| `etaLimitedHistoryBufferRatio` | 0.40 |
| `etaRoundingMinutes` | 5 |
| `etaMinRemainingMinutes` | 5 |

Implement a pure function with a contract equivalent to:

`calculateEtaRange(task, tasksAhead, resources, durationStats, now, policy)`

Algorithm:

1. **Duration estimate `d(testType)`:** use the mean of the last 5 completed tasks of that test type when at least 3 samples exist. Otherwise use the configured expected duration and set `limitedHistory=true`.
2. **Resource availability:** for each compatible resource, calculate its base availability as the maximum of `now`, shift start, known delay end and known outage end. If it has an active task, estimate that task's finish as `now + max(durationEstimate - elapsed, etaMinRemainingMinutes)`. The resource's `availableAt` is the later of the base availability and active-task finish. If it is down or delayed with no known recovery time, its `availableAt` is infinite. An audited interruption must update the active assignment before availability is recomputed.
3. **Tasks ahead:** include all currently eligible tasks ranked ahead of the target by the queue engine's own comparator, plus the same patient's earlier-routed tasks. Do not model future arrivals or future urgent insertions; document this limitation.
4. **Greedy list scheduling:** process tasks ahead in rank order. Assign each to the compatible resource with the smallest current `availableAt`; break ties by stable resource ID. Set the task's estimated start to that availability and advance the resource's availability by the task duration.
5. **Target start estimate:** calculate the earliest compatible resource availability, then take the maximum of that value, the latest estimated finish of unfinished predecessors, and the finish of the patient's earlier-routed tasks. Do not assume a hypothetical reassignment that has not been proposed and approved.
6. **Expected wait:** `expectedWait = max(0, targetStartEstimate - now)`.
7. **Buffer:** `buffer = max(etaMinBufferMinutes, ratio * expectedWait)`, where `ratio=etaBufferRatio`, or `etaLimitedHistoryBufferRatio` if the estimate relies on configured duration because history is insufficient.
8. **Range:** `lower = floor(max(0, expectedWait - buffer) / etaRoundingMinutes) * etaRoundingMinutes`; `upper = ceil((expectedWait + buffer) / etaRoundingMinutes) * etaRoundingMinutes`.
9. **Unavailable:** if no compatible resource has a finite `availableAt`, return `{ unavailable: true, reason: RESOURCE_UNAVAILABLE }`. If a required predecessor's estimate is unavailable, return `{ unavailable: true, reason: DEPENDENCY_ETA_UNAVAILABLE }`. Never return a numeric range in these cases.
10. **Display:** when `upper <= 5`, show "Next up (0–5 min)". Otherwise show "About {lower}–{upper} min (estimate)". Show a "limited history" note when applicable.

## 8.4 Required exact ETA tests

Use fixed fixtures and injected time. With the defaults above, verify:

- E1: compatible station idle, nobody ahead, duration 10 → `0–5`.
- E2: station busy; active task started 5 minutes ago with duration 15 (remaining 10), nobody ahead → `5–15`.
- E3: one idle station, 3 tasks ahead of 10 minutes each → expected wait 30, buffer 7.5 → `20–40`.
- E4: two idle stations, 3 tasks ahead of 10 minutes each → target start 10 → `5–15`.
- E5: overrun; active task started 40 minutes ago with configured duration 15, nobody ahead → minimum remaining 5 → `0–10`.
- E6: only 2 historical samples, expected wait 30 → limited-history buffer 12 → `15–45`, `limitedHistory=true`.
- E7: one station unavailable until 60 minutes from now, no alternative, nobody ahead → `45–75`.
- E8: all compatible stations down with unknown recovery → unavailable `RESOURCE_UNAVAILABLE`.
- E9: consultation predecessor is estimated to finish in 20 minutes, doctor free now → `15–25`.
- E10: predecessor ETA unavailable → unavailable `DEPENDENCY_ETA_UNAVAILABLE`.
- E11: doctor delayed for 45 minutes with known return time, nobody ahead → `30–60`.

Property tests:

- Identical inputs always produce identical output.
- `0 <= lower <= upper` whenever a range is returned.
- Adding a task ahead cannot reduce either bound, all else equal.
- No output presents a single exact minute as a guarantee.

## 8.5 Limitations and communication

- Recompute after relevant arrivals, calls, starts/completions, resource changes, outages, delay changes, clock advances and queue-policy changes.
- Future arrivals, future urgent insertions and unapproved hypothetical reassignments are not predicted.
- Do not label the range as a confidence interval unless a defensible statistical method is implemented.
- If history is insufficient, use configured defaults and show the limited-history note.
- If no compatible resource or prerequisite estimate exists, show "ETA unavailable — waiting for resource/prerequisite" instead of a number.
- Always label ETA as an estimate and never imply clinical advice or guaranteed service time.

---

# 9. Dataset and Simulation Strategy

All records are fictional.

## 9.1 Base seed dataset

| Entity | Target |
|---|---:|
| Fictional patients | 500 |
| Visits for the demo day | 500 |
| Appointment visits | 350 (70%) |
| Walk-in visits | 150 (30%) |
| Doctors | 12 |
| Diagnostic stations | 8 |
| Test types | 10 |
| Staff roles | Receptionist, Doctor, Manager |
| Service tasks | More than 500 (multi-service visits) |

The 350/150 split is a transparent interpretation of the "approximately 30% walk-in" figure, not an observed distribution.

## 9.2 Ten sample service types

Complete Blood Count; Blood Glucose; Lipid Profile; Urine Routine; ECG; Ultrasound; X-Ray; Thyroid Profile; Liver Function Test; Doctor Consultation. Fictional catalogue items for scheduling only; no results stored or interpreted. Each has a compatible resource category and a configurable expected duration, stored in the database.

## 9.3 Capacity sanity check (required before writing the seed)

FIFO and FlowDesk only differ under contention. Before seeding, compute separately for station-based tests and doctor consultations:

- `total_demand_minutes` from all generated service tasks.
- `scheduled_capacity_minutes` from compatible resources and their shifts.
- `demand_to_capacity_ratio = total_demand_minutes / scheduled_capacity_minutes`.

Target an average demand-to-capacity ratio around 80–95% for the full operating window, with selected local morning windows allowed to exceed 100% to create realistic contention. **Actual resource utilisation cannot exceed 100% of scheduled available time** for a single resource; a ratio above 100% is offered demand, not achieved utilisation. Define whether planned breaks and outage time are excluded from the capacity denominator and use that definition consistently. If the entire day is permanently overloaded, waiting metrics become uninformative; if it is mostly empty, the policies will look similar. Record input assumptions and computed load figures in `docs/simulation-evidence.md`.

## 9.4 Seed quality

The seed script must: use a fixed seed; be idempotent or safely resettable; generate fictional names and obviously fake phone numbers; create 12 doctors with varied shifts/capabilities and 8 stations with overlapping but non-identical capabilities; create 350 appointment and 150 walk-in visits distributed across the 12-hour window; include valid multi-test dependencies (no cycles); include completed historical services so duration estimates work; avoid assigning an exclusive resource to overlapping active tasks; ensure dashboard metrics derive from stored records.

Two snapshots:

- `seed:day-start` — 08:00, visits registered, about 20 walk-ins waiting, nothing completed. For the live demo.
- `seed:midday` — about 11:00 with history (completed tasks, some waits, one logged outage). For manager insights and duration statistics. Historical durations are drawn from a fixed-seed distribution around the configured estimate.

**Seed safety:** the seed script refuses to run against a production database (identified by an environment marker) unless `ALLOW_SEED=true` AND a typed confirmation argument is supplied.

## 9.5 Scenario fixtures

Small, deterministic, independently resettable fixtures: early arrival; fifteen-patient burst; staff-marked urgent insertion; doctor 45 minutes late; multi-test dependency; station 60-minute outage; late arrival beyond grace; no-show and return after 15 minutes; procedure overrun (15 expected, 40 actual); walk-in waiting 90 minutes; idle resource while compatible tasks wait. Scenarios must not contaminate one another; record fixture name, seed, simulated start time and events.

---

# 10. FIFO vs FlowDesk Simulation (Bonus)

Lower priority than the core engine and tests.

## 10.1 Purpose

Compare two transparent policies on the same fictional event stream to understand trade-offs in waiting time and completed work. Do not present it as proof of real-world performance.

## 10.2 Definitions

- **Operational FIFO baseline:** oldest eligible task first for a compatible resource, still respecting hard eligibility, dependencies, patient exclusivity, resource capability and staff-designated urgency. FIFO may not assign an impossible task.
- **FlowDesk:** the same hard constraints plus tiers, appointment adherence and aging.

## 10.3 In-memory discrete-event simulator

Because the engine is pure, build the comparison as a standalone simulator that does not touch the database:

- Input: fixture (arrivals, durations, resources, disruptions) + policy (FIFO | FlowDesk) + seed.
- Output: per-task start/finish and aggregate metrics as JSON, saved to `SimulationRun`.
- Both policies receive the identical event stream (the same object, not regenerated).
- Runs 500 patients in milliseconds so it can run inside tests and CI.
- Determinism test: same seed and policy twice gives byte-identical output.

## 10.4 Pre-registered hypothesis

Document before running: FlowDesk is expected to reduce **maximum wait** and the **count of waits over 90 minutes**; mean wait may be similar. Report actual results either way.

## 10.5 Metrics

Mean, median and (when meaningful) 90th-percentile wait; maximum wait; completed tasks by end of run; tasks still waiting; prolonged-wait count; resource busy/idle time where event data supports it.

## 10.6 Evidence rules

- Identical inputs for both policies; deterministic seed.
- Store/export run settings and raw summary output in `docs/simulation-evidence.md` with seed, run date and load model.
- Report neutral or worse results honestly.
- Label every result: **"Simulation results on fictional sample data; not production or clinical outcome evidence."**
- Never put estimated or invented improvements into the client PDF. If not implemented and verified, omit this module from the presentation.

---

# 11. Data Model — Logical Requirements

Normalised relational model in PostgreSQL. Exact Prisma names and types are the agent's choice; relationships and integrity requirements below are mandatory.

## 11.1 Core entities

- **StaffUser:** Clerk user ID; display name/email; role (`RECEPTIONIST`, `DOCTOR`, `MANAGER`); `active` flag; `canAssignUrgency` boolean (default false, honoured only for DOCTOR/MANAGER); `demoReviewer` boolean (default false); optional wall-clock `accessExpiresAt`; optional link to Doctor; wall-clock `createdAt`/`updatedAt`.
- **Patient:** internal ID; non-sequential public patient code; fictional display name; optional fake phone; created timestamp.
- **Visit:** patient link; visit day; type (`APPOINTMENT`, `WALK_IN`); appointment time; operational `arrivedAt`/`checkedInAt`; status; simulation run ID where applicable; link to status token record; wall-clock `createdAt`/`updatedAt`.
- **PublicStatusToken:** visit link; `tokenHash` (HMAC of the token with a server pepper; never the raw token); wall-clock `expiresAt` and `revokedAt`; wall-clock `createdAt`.
- **VisitStep:** visit link; test type link; status; urgent flag with actor, reason and operational `urgentAt`; operational `eligibleSince`, `calledAt`, `startedAt`, `completedAt`; assigned resource; requeue and fairness-credit metadata; `version` integer; actual duration derived from operational events; wall-clock `createdAt`/`updatedAt`.
- **TestType:** name/code; expected duration; required resource category (station or doctor capability).
- **TestDependency:** predecessor step; dependent step; enforced acyclic.
- **Doctor:** name/identifier; specialty/capabilities; shift start/end; availability state and delay estimate.
- **Resource / Station:** name/code; capabilities; availability state (available, busy, delayed, down); outage time range; `version` integer. A unified resource table or separate Doctor/Station tables with a shared capability mapping are both acceptable.
- **ResourceAssignment:** visit step; assigned resource; assignment state; operational `assignedAt`/`startedAt`/`releasedAt`; approving actor; optimistic version where needed.
- **EventLog (append-only):** actor (nullable for system/demo events); entity type and ID; event type; reason; metadata including **DecisionSnapshot** where applicable; `occurredAt` (operational timestamp); `recordedAt` (wall-clock timestamp set by the database default and never accepted from a client/simulator); simulation run ID. Audit ordering is by `recordedAt`, then stable ID.
- **PolicyConfig:** policy key/values, `policyVersion`, updated-by actor and timestamp.
- **SimulationState:** mode (real/demo), simulated operational time, current run ID; wall-clock `createdAt`/`updatedAt`.
- **SimulationRun:** scenario name; seed/configuration; operational simulated start/end; policy under test (FIFO/FlowDesk); summary metrics/raw result reference; wall-clock `createdAt`.

## 11.2 Database integrity

- Stable IDs and foreign keys; enums for status values.
- Indexes on patient code, visit day/status, task status/eligible time, resource status and foreign keys used by queue queries.
- Prevent duplicate active assignments for the same task/resource and a second active task for the same patient.
- Transactions with eligibility re-check and optimistic `version` check on approval.
- Prevent duplicate active tasks where the workflow forbids them; prevent cyclic or self dependencies.
- Persist timestamp instants in UTC and display operational times in `Asia/Kolkata`. Use two explicit time domains: operational timestamps drive the fictional centre workflow; wall-clock timestamps drive audit, record metadata, token/reviewer expiry, sessions and rate limiting. Do not accept wall-clock audit fields from client input.
- Store urgency reason, override reason and operational event history.
- No clinical report or diagnostic result data.
- Soft-cancel rather than hard-delete visits and steps; `EventLog` has no update/delete path in the application.

---

# 12. Technology Stack and System Architecture

Use this stack as a modular monolith. No microservices.

| Layer | Technology | Responsibility |
|---|---|---|
| Framework | Next.js App Router | Full-stack React application |
| Language | TypeScript strict mode | Shared typed domain |
| UI | React | Interfaces and interactions |
| Styling | Tailwind CSS | Responsive styling |
| Components | shadcn/ui | Accessible reusable components |
| Icons | Lucide | Interface icons |
| Charts | Recharts | Operational analytics |
| API | Next.js Route Handlers | REST endpoints |
| Database | Neon PostgreSQL | Persistent relational storage |
| ORM | Prisma | Schema, queries, relations, transactions |
| Authentication | Clerk | Staff identity/session |
| Validation | Zod | API, form and environment validation |
| Unit tests | Vitest | Pure engine and service logic |
| Component tests | React Testing Library (if time permits) | Critical UI behaviour |
| Browser test | Small Playwright smoke flow (if time permits) | Critical happy path |
| Live refresh | Polling (SSE optional) | Queue/dashboard refresh; no WebSockets |
| Hosting | Vercel-compatible | Optional deployment, subject to plan terms |
| Source control | Git + GitHub | Reviewable incremental commits |
| CI | GitHub Actions | Automated quality and security gates |

## 12.1 Architectural boundaries

1. **Presentation:** pages, forms, tables, charts, status components.
2. **API/transport:** request parsing, Clerk identity, `requireRole`, HTTP response.
3. **Application services:** registration, check-in, reconcile, queue approval, outage, doctor delay, no-show, requeue.
4. **Domain engine:** pure eligibility, prioritisation, routing, ETA and explanation functions.
5. **Persistence:** Prisma repositories and transactions.
6. **Clock/configuration:** validated environment, typed policy and separate operational/wall-clock providers.
7. **Database:** Neon PostgreSQL.

The engine must not import UI, Next.js, Clerk, Prisma or `process.env`.

## 12.2 Suggested project structure

```text
.
├── PRODUCT_PRD.md
├── The-Intelligent-Queue.pdf
├── README.md
├── INTERVIEW_GUIDE.md
├── SECURITY.md
├── .env.example
├── .github/workflows/ci.yml
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.ts
├── scripts/
│   └── check-hardcoding.ts
├── docs/
│   ├── implementation-plan.md
│   ├── build-status.md
│   ├── architecture.md
│   ├── database-design.md
│   ├── solution-design.md
│   ├── api-reference.md
│   ├── reflection.md
│   ├── demo-script.md
│   ├── security.md
│   ├── operations.md
│   ├── configuration.md
│   ├── change-playbook.md
│   ├── learning-notes.md
│   ├── decision-log.md
│   └── simulation-evidence.md   (only if the comparison is implemented)
├── src/
│   ├── app/
│   ├── components/
│   ├── features/
│   ├── lib/
│   │   ├── engine/        (pure; policy.ts lives here)
│   │   ├── clock/          (operationalNow / wallClockNow)
│   │   ├── auth/          (requireRole)
│   │   ├── validation/
│   │   ├── env.ts         (only place that reads process.env)
│   │   ├── logger.ts
│   │   └── db/
│   ├── server/
│   │   ├── services/
│   │   └── repositories/
│   └── types/
└── tests/
    ├── unit/
    ├── integration/
    ├── security/
    └── fixtures/
```

## 12.3 Database and environment setup

- Use Prisma migrations only; never ad-hoc schema changes in production.
- Pooled connection for runtime; direct connection for migrations where required by the Prisma/Neon setup. Follow the current official docs for the installed versions.
- Provide `.env.example` with names and safe dummy placeholders only. `.env*` (except the example) is git-ignored; verify with `git ls-files | grep env`.
- Separate Neon branches/databases for development, preview and production; never run dev tooling against production.

## 12.4 Live updates

Polling is acceptable. Refresh queue/dashboard after important mutations and at a modest interval. Use `aria-live` for queue changes. SSE is optional if simple and stable. No WebSockets.

---

# 13. API Requirements

Endpoint names may change; preserve the capabilities and authorisation rules. Return consistent JSON, validate all input with Zod, use meaningful status codes, never leak secrets or raw database errors.

## 13.1 Patients and visits
List/search patients (paginated); create patient; get patient by protected staff ID; create visit; check in; add steps; get visit workflow status; regenerate/revoke status link.

## 13.2 Appointments
Create/update/cancel; list by day/status; check in; mark late/rebook per policy.

## 13.3 Queue
List queue by service/resource/status; request next recommendation for a resource (returns decision + ranked candidates); approve and call; start; complete; record no-show; requeue; request/approve override; explain a recommendation from structured metadata; recommended patient order for multi-test patients.

## 13.4 Resources
List doctors/stations; update doctor availability/delay; update station availability/outage; list impacted tasks; propose compatible reassignment; approve reassignment with audit event.

## 13.5 Patient public status
Resolve by opaque token only; return the allowlisted fields (public visit reference, workflow state, ETA range, next step, updated time); no mutation endpoint for public access.

## 13.6 Simulation and analytics
Dashboard summary from real data; queue/resource metrics including avoidable idle minutes; start/reset named scenario (demo mode only); advance simulated clock (demo mode only); run FIFO/FlowDesk comparison if implemented; fetch recorded simulation outputs.

## 13.7 API quality rules
- Authenticate and authorise on the server, including object-level checks.
- Validate body, params and query; use `.strict()` schemas that reject unknown keys.
- Use transactions for approval/assignment/state changes and re-check eligibility inside them.
- Handle duplicate/concurrent requests with 409 conflicts.
- Paginate: default 25, hard maximum 100.
- Keep route handlers thin; business rules live in application/domain modules.
- Never return success when persistence fails.
- Error shape: `{ "error": { "code", "message", "requestId" } }`; details are logged server-side under the same `requestId`.

---

# 14. UX and Visual Direction

## 14.1 Design principle
A calm, premium, operations-focused SaaS interface. Clarity and scan speed beat decorative complexity.

## 14.2 Visual language
Light theme; white and soft neutral surfaces; deep navy sidebar and slate typography; one restrained primary colour (blue/indigo) with teal as secondary accent; consistent spacing; clear status-badge contrast; responsive tables and layouts; no excessive gradients or gratuitous animation.

## 14.3 Main navigation
Overview; Live Queue; Patients & Visits; Appointments; Doctors & Stations; Manager Insights; Chaos Panel (demo/manager only); Activity Log.

## 14.4 Required screens
- **P0:** Operations overview; patient/visit registration; Live Queue with decision explanation; doctor/station availability.
- **P1:** Patient public status page; manager bottleneck view; Chaos Panel and simulated clock.
- **P2:** FIFO comparison dashboard; extra analytics/configuration screens.

Every visible primary button performs a real supported action or is disabled with a stated reason. No dead buttons, no fake success.

---

# 15. Operational Scenarios and Expected System Response

Implement as named deterministic fixtures and demonstrate as many as can be completed reliably.

| Scenario | Trigger | Expected system behaviour |
|---|---|---|
| Centre opens | 20 patients waiting at 08:00 | Register/seed arrivals; produce compatible eligible queues |
| Early arrival | 10:00 appointment arrives 08:15 | Mark early; no queue jump; controlled early-fit only when otherwise idle |
| Arrival burst | 15 new patients in 5 minutes | Persist all; recompute queues and ETAs; no duplicate or lost tasks |
| Urgent case | A user with `canAssignUrgency` marks urgent | Record actor/reason; rank Tier 0 among eligible compatible tasks; explain |
| Doctor delay | Doctor 45 minutes late | Mark unavailable; show impacted tasks; suggest reassignment for approval |
| Multiple tests | Blood + ultrasound + consultation | Call the two tests one after the other in routed order; block consultation until both complete; show next-step instruction |
| Equipment failure | Station down 60 minutes | Stop new allocations; show impact; propose reroute or show blocker |
| Late arrival | 45 minutes after appointment | Apply grace rule; treat as walk-in from actual arrival; no front-of-line jump |
| No-show | Patient does not respond | Hold 10 minutes after call; mark no-show; allow requeue with retained credit |
| Procedure overrun | 15-minute procedure takes 40 | Keep resource occupied; use actual duration; refresh ETA after completion |
| Fairness problem | Walk-in waited 90 minutes | Promote to Tier 1; explain current position |
| Manager review | Queue rises while resources look idle | Show avoidable idle minutes with root causes; rule-based suggestions |

Clinical urgency is always a staff decision. The software only records and operationalises the authorised designation.

---

# 16. QA and Automated Test Plan

Build and test the engine first. Use Vitest with an injected fixed clock so all time-dependent tests are deterministic.

## 16.1 Mandatory pure-engine tests

1. Authorised urgent task is recommended first among eligible compatible tasks.
2. A blocked urgent task is not assigned to an unavailable/incompatible resource.
3. A receptionist without urgency permission cannot assign urgent status (service-level test).
4. Appointment inside its service window receives the documented bonus.
5. Appointment far too early is not selected ahead of due work.
6. Appointment more than 15 minutes late is treated as walk-in/rebooked by policy.
7. Aged walk-in gets stronger priority than newly arrived normal work.
8. A 90-minute waiter is promoted to Tier 1.
9. Incomplete dependency blocks the dependent step.
10. Completing all prerequisites makes the dependent step eligible.
11. Incompatible station is never selected.
12. Unavailable/down station is never selected.
13. Delayed/off-shift doctor is never selected.
14. No-show timer starts only after the call.
15. No-show is not marked before the 10-minute hold expires.
16. Returning no-show receives only the capped retained credit.
17. Urgent displacement preserves wait and applies only the capped credit.
18. A resource remains occupied during an overrun.
19. Tie-breaking is deterministic.
20. Empty eligible queue returns a clear no-eligible result with reason categories.
21. ETA returns a range or an explicit unavailable reason, never an invented exact promise.
22. A patient with two eligible tasks cannot be called for both at once.
23. After the first task completes, the patient's second task becomes selectable.
24. Smart routing orders a patient's tasks by free-resource/shorter-queue, then longer duration.
25. `reconcile(now)` is idempotent and expires a no-show only at exactly the configured hold.
26. Changing a policy value changes engine behaviour (nothing baked in).
27. Simulator determinism: same seed and policy twice gives identical output (if the simulator is built).
28. The ETA tests E1–E11 in Section 8.4 return the exact documented ranges/unavailable reasons.
29. ETA property checks: deterministic output; valid ordered range; adding work ahead does not reduce the estimate; no guaranteed single-minute promise.
30. A demo event stores simulated `occurredAt` and real database `recordedAt`.
31. Advancing simulated time by hours does not expire a public token or reviewer access.
32. A client-supplied `recordedAt` is ignored/rejected.
33. No-show hold expiry follows operational time, not wall-clock time.
34. Engine rejects/does not import wall-clock providers, direct `Date` APIs, environment variables or randomness.

## 16.2 API/integration checks

Patient persists and can be re-fetched; visit and tasks are created consistently; two simultaneous approvals for the same task/resource result in exactly one success (409 for the other); invalid state transitions are rejected; urgent change and override create audit events; station outage prevents new assignment; reset removes only demo-tagged rows.

## 16.3 Mandatory security and permission tests

These are named minimum test cases, not a promise that the suite contains exactly 15 tests. Add individual tests for each matrix row and keep the test count/results truthful.

**Authentication and role checks**

1. Unauthenticated request to any staff API returns 401.
2. Wrong role returns 403 (for example receptionist on manager-only override/outage; non-reviewer on simulation; doctor on another doctor's queue).
3. A deactivated staff user is rejected.
4. A role sent in body or header is ignored; role is read from the database staff record.
5. A staff user with expired `accessExpiresAt` is rejected regardless of simulated time.
6. An invited Clerk user without a provisioned `StaffUser` row gets 403.

**Urgency permission matrix**

7. Manager without `canAssignUrgency` gets 403 when assigning/removing urgency.
8. Manager with `canAssignUrgency=true` succeeds with a mandatory reason.
9. Doctor with `canAssignUrgency=true` succeeds with a mandatory reason.
10. Doctor without the flag gets 403.
11. Receptionist gets 403 regardless of a malformed flag value.
12. Changing a user's urgency flag creates an audit event with actor, target and old/new values.
13. A user cannot grant or revoke their own urgency permission.

**Public patient status and reviewer access**

14. Valid public token returns only the explicit allowlisted fields (snapshot test).
15. Invalid, expired and revoked tokens return an identical generic 404.
16. Public token cannot call any mutation route.
17. Public status rate limit triggers at the configured threshold.
18. Advancing simulated time does not expire a public token or reviewer access; wall-clock expiry does.
19. A `demoReviewer` is allowed only within the documented demo scope when `DEMO_MODE=true`.
20. `demoReviewer` grants no additional access when `DEMO_MODE=false`.
21. Reviewer access expiry and deactivation are enforced on every protected request.

**Demo isolation, input and concurrency**

22. With `DEMO_MODE=false`, simulation/reset/clock endpoints return 404.
23. Reset removes only rows tagged with the active demo `simulationRunId`; unrelated rows survive.
24. A mutation with mismatched `Origin` is rejected.
25. Zod rejects unknown keys and oversized pagination.
26. Error responses contain no stack trace, SQL text or internal paths.
27. Concurrent approvals: exactly one succeeds and the other receives 409.
28. Security headers are present on a sample response.
29. The production build contains no secret values and `env.ts` fails fast on missing/invalid required variables.
30. Client-supplied wall-clock audit timestamps are ignored/rejected; the database sets `recordedAt`.
31. A manager cannot assign urgency unless `canAssignUrgency=true`; ordinary manager operations remain available.


## 16.4 Quality gates (actually run and record)

Prisma schema validation; migration status; deterministic seed; Vitest suite; TypeScript type check; ESLint; hardcoding/secret check; production build; `npm audit`; one critical browser smoke flow if time permits. Do not hide failures: fix them or list them verbatim as known limitations.

## 16.5 CI pipeline (GitHub Actions)

Order: install (frozen lockfile) → `prisma validate` → `prisma migrate deploy` on a CI database → typecheck → lint → hardcoding/secret check (+ gitleaks) → unit tests → integration and security tests → production build → bundle secret scan → `npm audit`. Report real results in `docs/build-status.md`.

---

# 17. Security, Configuration and Production Hygiene

## 17.1 Zero-hardcoding policy

Must NOT appear in application runtime code: secrets, keys, tokens, passwords, connection strings, webhook URLs; absolute app URLs/domains (use `APP_URL`); user IDs, Clerk IDs, emails or role checks by email; doctor/station/test/patient seed data inside business logic; dashboard numbers, counts, placeholder or lorem content in runtime paths; or magic numbers in the scheduling engine.

Allowed constants: enums, status names, HTTP codes and the single validated policy module. Seed fixtures and test fixtures may contain deterministic fictional data, but they must be clearly isolated from production runtime logic.

Enforcement (run it, do not just claim it):

- `scripts/check-hardcoding.ts` scans application source under `src/**`, excluding `**/*.test.ts(x)`, `tests/**`, `docs/**` and Markdown files.
- `process.env` is allowed only in `src/lib/env.ts`, `next.config.*`, `prisma/seed.ts`, `scripts/**` and tool configuration files (`*.config.*`). Everywhere else in application code it is accessed through validated `env.ts`.
- URL literals are allowed only in a dedicated security-header/CSP allowlist module, XML/SVG namespace strings and tests/docs. App URLs use `APP_URL`.
- Secret patterns (live/test secret keys with realistic bodies, credentialed Postgres URLs, private-key headers and bearer tokens) are scanned everywhere, including tests and docs. Placeholders must be obviously fake and start with `FAKE_` or `EXAMPLE_`; `.env.example` may contain these placeholders only.
- Engine rules: `Date.now()`, `new Date()`, `process.env`, `wallClockNow()` and `Math.random()` are forbidden in `src/lib/engine/**`.
- Inline suppression is allowed only as `// hardcode-ok: <reason>` on a single line. The checker must print the count and list of all suppressions.
- `.gitleaks.toml` allowlists only documented safe placeholders in `.env.example`; never allowlist real-looking secrets.
- The checker has positive and negative fixture tests: each rule must fire on a bad sample and stay silent on an allowed sample.

## 17.2 Environment and configuration

- `src/lib/env.ts` parses `process.env` with Zod at startup and fails fast, listing missing variable **names** only, never values.
- Only non-secret values use the `NEXT_PUBLIC_` prefix (Clerk publishable key, app URL). After a production build, scan `.next/static` for secret prefixes and fail if any are found.
- Database access over TLS (`sslmode=require`) using a least-privilege database user.
- Required variable names: `DATABASE_URL`, `DIRECT_URL`, `CLERK_SECRET_KEY`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `APP_URL`, `DEMO_MODE`, `PUBLIC_TOKEN_PEPPER`, `RATE_LIMIT_*`, plus `ALLOW_SEED`/`DEV_AUTH_STUB` where applicable.

## 17.3 Authentication and authorisation
As specified in Section 4.4.

## 17.4 Public patient status link (hardened)

- Token: 32 random bytes from `crypto.randomBytes`, base64url. Store only `HMAC-SHA256(token, PUBLIC_TOKEN_PEPPER)`; compare in constant time.
- `expiresAt` is a fixed wall-clock duration from issue (default 24 hours, configurable) and `revokedAt` is wall-clock; reception can regenerate, which revokes the old token. Simulated clock advances never expire tokens.
- Invalid, expired and revoked tokens return the same generic 404 (no enumeration signal).
- Explicit field allowlist: public visit reference, stage, ETA range, next-step text, updatedAt. A snapshot test fails if any other field appears.
- Response headers: `Cache-Control: no-store`, `X-Robots-Tag: noindex`, `Referrer-Policy: no-referrer`.
- Rate limit per IP and per token hash (for example 30 requests/minute), measured using wall-clock time. If no external limiter is used, implement a database-backed or shared-store limiter where practical; if using an in-memory limiter, document that it is per-instance and not globally consistent on serverless.
- Read-only; no mutation route accepts a public token.

## 17.5 API and input security

- Zod-validate body, params and query on every route with `.strict()`.
- Prisma parameterised queries only; no `$queryRawUnsafe`; any raw SQL uses the tagged template and is reviewed.
- Request body size limit.
- Mutating routes verify that `Origin`/`Host` match `APP_URL`; session cookies are `Secure; HttpOnly; SameSite=Lax` (verify Clerk defaults).
- Queue actions are idempotent or use an idempotency key; the `version` check prevents duplicate assignments on retries and double-clicks.
- Safe errors: stable error shape, no stack traces, SQL text or internal IDs.
- Simulation, reset, scenario and clock endpoints return 404 when `DEMO_MODE=false`; when true, they return 403 unless the actor is a Manager or a specifically scoped `demoReviewer`. The reviewer scope may operate only on demo-tagged records. Reset deletes only rows tagged with the active demo `simulationRunId`.

## 17.6 Security headers and browser hardening

Configure in `next.config` / middleware: `Content-Security-Policy` (self plus required Clerk/font hosts only; no `unsafe-eval`; nonces for inline scripts if needed); `Strict-Transport-Security: max-age=63072000; includeSubDomains`; `X-Content-Type-Options: nosniff`; `Referrer-Policy: strict-origin-when-cross-origin`; `Permissions-Policy` disabling camera, microphone and geolocation; `frame-ancestors 'none'`; disable `X-Powered-By`. No third-party analytics or trackers in the MVP.

## 17.7 Data protection and audit

Fictional data only, but designed as if real: minimum fields, no clinical results or notes. Logs and error reports never contain names, phone numbers, tokens or secrets (use patient codes). `EventLog` is append-only. Timestamps in UTC. Database constraints back up application rules.

## 17.8 Observability and operations

- `/api/health` (liveness) and `/api/ready` (database reachable) return only `{ "status": ... }`, never versions, hostnames or secrets.
- Structured JSON logs with `requestId`, route, actor role, outcome and latency via `src/lib/logger.ts`; no `console.log` in committed code.
- Deploy with `prisma migrate deploy`; never `migrate dev` or `db push` against production.
- `docs/operations.md`: environments, variable names, migration and seed safety, backup/restore (Neon point-in-time restore/branching), rollback of a bad migration, secret rotation, token revocation.
- Error boundaries and branded 404/500 pages; retry on transient API failures.

## 17.9 Dependency and supply-chain hygiene

Commit the lockfile; pin major versions; remove unused packages; run `npm audit --omit=dev` and record results (no unresolved high/critical issues, or each documented); Dependabot/Renovate config; `LICENSE` and `SECURITY.md` (how to report a vulnerability).

## 17.10 Production-clean checklist

- No dead buttons, "coming soon", lorem ipsum or hardcoded demo numbers on any page.
- Loading, empty, error and success states on every list/action.
- No `TODO`/`FIXME`/`debugger`/commented-out code in committed source (CI grep).
- No debug or test-only routes reachable in a production build.
- Accessibility basics: labels, focus states, keyboard navigation, WCAG AA contrast, `aria-live` for queue updates.
- Responsive checks at 360px, 768px and 1280px+.
- `next build` passes with zero type and lint errors.

## 17.11 Honest security claims

Write `docs/security.md` with a short threat model (assets, actors, entry points, top threats such as token guessing, privilege escalation, IDOR, double-submit/replay and demo-endpoint exposure), the mitigations implemented, and **known limitations** (no penetration test; rate-limit scope; demo credential handling; not designed or certified for real patient data or regulatory compliance).

---

# 18. Metrics and Definition of Terms

- **Arrival time:** patient physically arrives or is registered as a walk-in.
- **Check-in time:** reception confirms presence.
- **Eligible waiting start:** time all hard prerequisites and appointment constraints are first satisfied.
- **Eligible wait / effectiveWait:** current time minus eligible waiting start, plus only the documented retained credits.
- **Service start / completion / duration:** actual times; duration = completion minus start.
- **Resource busy time:** sum of actual service intervals without overlap double-counting.
- **Resource utilisation:** busy time divided by scheduled available time for the window (state clearly whether outage downtime is excluded).
- **Avoidable idle minutes:** as defined in Section 3.6.
- **ETA range:** an estimated window for the next relevant service, never a guaranteed time.

All timestamp instants are stored in UTC and displayed in `Asia/Kolkata`.

- **Operational time:** drives demo/real business workflow; simulated in demo mode, real in normal mode.
- **Wall-clock time:** always actual server time; drives audit recording, record metadata, reviewer/token expiry, sessions and rate limiting.
- **`EventLog.occurredAt`:** operational event time; in demo mode it may be simulated.
- **`EventLog.recordedAt`:** wall-clock database timestamp set by the database default; never accepted from a client or simulated clock. Audit ordering uses `recordedAt`, then stable ID.

---

# 19. Eight-Hour Active Work Plan

| Time | Focus | Deliverable |
|---|---|---|
| 0:00–1:00 | Read assessment, assumptions, schema, capacity check, seed plan, architecture | Implementation plan, ERD draft, env/policy modules |
| 1:00–3:00 | Pure engine and tests | Eligibility, tiers, routing, explainability, core Vitest coverage |
| 3:00–5:00 | Database/API and key vertical slice | Auth with role checks, registration, queue approve/call/start/complete, persistence |
| 5:00–6:00 | Disruptions and visibility | Doctor delay, station outage, arrival burst, urgent insert; simulated clock if stable |
| 6:00–7:00 | Patient status / manager insights or FIFO comparison | Only what core stability allows; never fake outputs |
| 7:00–8:00 | QA, security tests, docs, reflection, demo | Real test results, README, diagrams, 3–5 minute recording |

## 19.1 Priority order

**P0 — must work:** schema, migration and deterministic seed (after the capacity check); `env.ts` and policy modules; pure engine with injected clock and the engine tests; explainable "Why this patient next?"; registration and persistence; resource compatibility and availability; patient exclusivity and multi-test dependencies; core state transitions with transactional approval; Clerk auth with server-side role checks; usable Live Queue; README.

**P1 — high-value:** Chaos Panel (doctor delay, station outage, burst, urgent); simulated clock and safe reset; manager insights with avoidable idle minutes; ETA ranges and public status page (hardened token); human approval, audited override and DecisionSnapshot; security tests and CI.

**P2 — bonus:** FIFO vs FlowDesk simulation; richer analytics; SSE; extra Playwright coverage; animations and configuration screens.

## 19.2 Cut order if behind schedule

Cut in this order: Playwright, SSE, richer analytics, FIFO UI page (keep the script and markdown report), extra security headers beyond the core set. **Never cut:** the engine, engine tests, persistence, explainability, Live Queue, doctor-delay and station-outage behaviour, server-side authorisation, or the public token hardening.

## 19.3 Change playbook

Shortlisted candidates receive a new requirement live. Before submission, write `docs/change-playbook.md` (which file, which test) for three rehearsed changes: (1) per-test-type priority; (2) doctor lunch break; (3) a staff-set "fasting patient" flag that moves a blood-test task up within its tier. Such flags remain staff decisions; the system never infers them.

---

# 20. Git Workflow and Candidate Ownership

## 20.1 Branch strategy

- Use `main` as the primary and only routine development branch for this assessment.
- Make development commits directly on `main`, provided the working tree is understood and the changes are safe.
- Do not create feature branches for ordinary work unless a genuine isolation need arises; if one is created, explain why and merge it back normally.
- If Git is not initialized, inspect the workspace first, then initialize the repository with `main` as the initial branch.
- Before making changes, inspect `git status`, `git branch --show-current` and recent history. Never overwrite or discard existing user work.
- Do not push to GitHub or any remote unless the candidate explicitly authorizes the push.

## 20.2 Commit strategy

Make small, meaningful commits after each **implemented and verified** milestone. A commit must represent real work, not an attempt to make activity look larger. Use Conventional Commit style:

- `docs:` documentation and specification changes
- `chore:` project setup and tooling
- `feat:` new functionality
- `fix:` verified bug fixes
- `test:` automated tests and fixtures
- `refactor:` code improvements without behavior changes
- `security:` security controls and hardening
- `ci:` CI/CD workflow changes

Suggested milestone sequence (adjust to actual implementation; do not create a commit for a feature that was not implemented):

1. `docs: finalize FlowDesk product requirements`
2. `chore: initialize Next.js application and tooling`
3. `feat(config): add validated environment and policy modules`
4. `feat(db): add relational schema and migrations`
5. `feat(seed): add deterministic fictional dataset and capacity report`
6. `feat(engine): implement eligibility tiers and resource-aware routing`
7. `test(engine): cover fairness urgency dependencies ETA and disruptions`
8. `feat(api): implement authenticated patient and visit workflows`
9. `feat(queue): add transactional recommendation approval and audit snapshots`
10. `feat(ui): build operations dashboard and explainable live queue`
11. `feat(simulation): add demo-gated operational scenario controls`
12. `feat(patient-status): add read-only token-based status page`
13. `test(security): add permission token concurrency and demo-gating tests`
14. `ci: add verified quality and security pipeline`
15. `docs: complete architecture solution design and demo guide`

## 20.3 Pre-commit verification

Before every commit:

1. Inspect `git status` and `git diff`.
2. Stage only files related to the milestone; review `git diff --cached`.
3. Run relevant tests/checks for the changed code.
4. At suitable milestones run Prisma validation, typecheck, lint, hardcoding/secret checks and the production build.
5. Ensure `.env`, credentials, secrets, invitation links, database dumps, real personal data and build artifacts are not staged.
6. Commit only verified changes; do not claim a feature is complete merely because code was generated.
7. Record commit hash, message, files/area changed, commands executed, actual results and known issues in `docs/build-status.md`.

## 20.4 History integrity and safety

- Never create fake, empty, backdated or meaningless commits.
- Never fabricate author identity, timestamps, test status or development history.
- Never amend, squash, rebase, force-push or rewrite existing history merely to make progress appear different.
- Never use destructive commands such as `git reset --hard`, force push, branch deletion or history rewrite without explicit candidate approval.
- Never commit secrets or `.env` files. Review staged files and, at appropriate milestones, inspect `git log -p` for accidental secrets.
- Do not commit generated database dumps, unnecessary build artifacts or real patient data.
- Do not push to a remote unless explicitly authorized.

## 20.5 Candidate ownership and progress reports

At the end of each verified milestone, report:

- Commit hash and commit message.
- Files/areas changed.
- Features completed and what remains incomplete.
- Commands actually executed and their actual results.
- Known limitations or failing checks.
- How to run or demonstrate the completed work.
- A 3–5 minute learning briefing: plain-Hinglish concept explanation, simple-English interview answer, actual code path/symbols, relevant test and one practice question.
- The next milestone.

The candidate must be able to explain: why eligibility precedes ranking; how a task becomes eligible; why the patient is a constrained resource; how tiers, appointment bonus and aging interact; why urgency is permission-gated and resource-scoped; how compatibility works; how optimistic concurrency prevents double assignment; how lazy reconciliation works on serverless; how operational and wall-clock time differ; how ETA is calculated; how the public token is protected; how the FIFO comparison is kept fair; and what each security control does and does not protect against.

Use AI coding tools transparently; review and understand every important submitted function; disclose AI usage in the README and reflection.

---

# 21. Final Client-Facing PDF — Produce After Implementation

Separate from this engineering PRD; created only after the app and screenshots exist.

Recommended title: **FlowDesk — A More Explainable Way to Coordinate Patient Flow**

Seven pages:
1. **Cover:** name, tagline, "Prepared for the diagnostic-centre assessment"; do not invent a client name.
2. **Problem understanding:** patient, receptionist, doctor and manager pain points from the assessment; why this is multi-resource flow, not a token list.
3. **Product approach:** explainable queue, resource-aware eligibility, fairness aging, smart routing, human approval.
4. **Product walkthrough:** actual screenshots of Live Queue, "Why this patient next?", patient status page and manager view.
5. **Operational scenarios:** doctor delay, outage, burst, multi-test dependency; distinguish implemented from planned.
6. **Evidence and technical approach:** real stack, architecture, seed/simulation settings, actual test results, security practices used, and the FIFO comparison only if implemented and executed.
7. **Limitations and next steps:** out-of-scope items, pilot validation needed, modest rollout roadmap.

PDF rules: calm premium design, one brand colour, generous white space; actual screenshots only; real computed numbers only, labelled "Simulation results on fictional sample data"; no invented productivity, revenue or waiting-time claims; no testimonials; no claims against other candidates or products; mark unbuilt features as future work; accessible technical detail; verify any links before including them.

A concise engineering package accompanies it: repository, README, `docs/solution-design.md`, architecture and ER diagrams, `docs/security.md`, test and CI results, and the 3–5 minute recording.

---

# 22. Required Documentation and Final Submission

`README.md` (install, env, database, migrations, seed, run, test, build; **Security notes**; **Configuration**; AI-usage disclosure); `SECURITY.md`; `PRODUCT_PRD.md`; root `INTERVIEW_GUIDE.md` (candidate-friendly project explanation and mock interview prep); `docs/implementation-plan.md`; `docs/build-status.md` (not started / in progress / verified / blocked / known limitation); `docs/architecture.md` (Mermaid diagram and component responsibilities); `docs/database-design.md` (ER diagram, constraints); `docs/solution-design.md` (understanding, challenged assumptions, assumptions, prioritisation, trade-offs, fairness definition, deliberate simplifications); `docs/api-reference.md`; `docs/reflection.md`; `docs/demo-script.md`; `docs/security.md`; `docs/operations.md`; `docs/configuration.md` (every policy setting, default, meaning, who can change it); `docs/change-playbook.md`; `docs/learning-notes.md` (simple Hinglish lessons tied to real code); `docs/decision-log.md` (alternatives, rationale and verified implementation status); `docs/simulation-evidence.md` (only if the comparison is implemented).

## 22.1 Demo recording map (3–5 minutes)

Record only after every beat works from a clean reset.

| Beat | Action | What the viewer must see |
|---|---|---|
| 08:00, 20 waiting | day-start seed | queues per test, ETA ranges |
| 08:30, burst of 15 | Burst button | queue and ETA update, no lost tasks |
| 08:45, urgent | Mark urgent with reason | Tier 0 first, displaced ETA change, Why panel |
| 09:00, doctor late | Delay 45 min | impacted tasks, reassignment suggestion, human approval |
| 09:15, multi-test | patient status page on mobile | next-step instruction, consultation blocked |
| 09:30, machine down | Outage 60 min | no new allocations, reroute suggestion |
| 10:30, fairness | advance clock | prolonged-wait flag, Tier 1 promotion |
| 11:00, manager | Insights | avoidable idle minutes with root causes |

## 22.2 Reflection answers to prepare

Hardest problem; what was intentionally left out; where the solution could fail; what to improve in another week; how the approach changes at 5,000 patients per day across multiple locations (per-location partitioned queues, event-driven engine with workers, Redis for shared state and rate limits, read replicas, durable simulation clock replaced by real time, per-tenant isolation). Suggested honest answers: hardest = fairness versus urgency balance and ETA honesty; left out = SMS/WhatsApp, full RBAC administration, ML duration prediction, dual-resource tasks; could fail = poor duration estimates, excessive overrides, single-instance rate limiter; next week = notifications, learned durations, what-if simulator, pen-test.

---

# 23. Definition of Done

The MVP is **ready for assessment review** only when all applicable P0 items are verified:

- [ ] Assignment PDF requirements mapped to this PRD.
- [ ] Application starts from the documented instructions.
- [ ] Neon/PostgreSQL persistence works; Prisma validation and migrations succeed.
- [ ] Capacity check done and recorded; deterministic seed creates the expected baseline.
- [ ] Patient registration persists across refresh/re-fetch; a visit can hold multiple steps.
- [ ] Dependency-blocked tasks and patients already in service cannot be selected.
- [ ] Resource compatibility and availability are enforced.
- [ ] The engine uses injected time/policy and deterministic tie-breaking.
- [ ] Urgency requires `canAssignUrgency=true` for an eligible DOCTOR/MANAGER; all permission changes and urgency decisions are audited and urgency is never inferred.
- [ ] Operational and wall-clock time are separated; demo clock changes cannot alter audit/token/reviewer expiry.
- [ ] "Why this patient next?" reflects the real decision; DecisionSnapshot stored on approval.
- [ ] Approval re-checks eligibility transactionally with optimistic versioning (verified by the concurrency test).
- [ ] Engine tests, ETA E1–E11 tests, ETA property tests and time-domain tests execute and results are recorded.
- [ ] Doctor delay and station outage behaviour verified, or honestly marked incomplete.
- [ ] Scoped hardcoding checker and its positive/negative fixture tests pass; `env.ts` fail-fast is verified; no secret appears in the Git history (spot-check `git log -p`).
- [ ] All security/permission tests in Section 16.3, including urgency matrix and reviewer expiry cases, are executed and recorded.
- [ ] `DEMO_MODE=false` exposes no simulation surface.
- [ ] CI pipeline green, or failures listed verbatim.
- [ ] Type check, lint and production build run; outcomes reported.
- [ ] No placeholder content or dead UI (17.10).
- [ ] README, solution design, architecture, `docs/security.md`, `docs/operations.md`, `docs/configuration.md`, `SECURITY.md` present.
- [ ] `INTERVIEW_GUIDE.md`, `docs/learning-notes.md` and `docs/decision-log.md` are updated to reflect the actual code, actual tests and verified implementation status.
- [ ] Candidate can give a 60-second overview, trace one recommendation end-to-end, explain at least three key trade-offs and answer the project-specific questions in Section 27 without reading verbatim.
- [ ] Known limitations written honestly.
- [ ] Git history contains meaningful, verified milestone commits on `main`; no fake commits, destructive history changes or unauthorized remote pushes.

P1/P2 features are shown as complete only after being implemented and verified.

---

# 24. Antigravity Kickoff Prompt

Paste after placing `PRODUCT_PRD.md` and `The-Intelligent-Queue.pdf` in the project root:

```text
Act as my Senior Product Engineer, System Architect, Full-Stack Engineer, Security-minded Backend Engineer and Senior QA Engineer.

Read PRODUCT_PRD.md (version 3.2, the single source of truth) and The-Intelligent-Queue.pdf completely before making code changes. The assessment PDF governs mandatory submission requirements. If a PRD assumption conflicts with a mandatory assessment instruction, document the conflict and follow the assessment.

Inspect the repository and installed package versions. Do not overwrite existing working code blindly. Create docs/implementation-plan.md and docs/build-status.md, then begin implementation. Do not stop after producing a plan.

Use the required stack: Next.js App Router, TypeScript strict mode, Tailwind CSS, shadcn/ui, Neon PostgreSQL, Prisma, Clerk, Zod, Vitest, GitHub Actions. Use a modular monolith. Keep the scheduling engine pure TypeScript under src/lib/engine, independent of React, Next.js, Prisma, Clerk and process.env.

Before seeding, perform and record the capacity sanity check (PRD 9.3). Build the validated env module, separate operational/wall-clock providers and validated policy module first. Then build the engine and its deterministic tests: injected operational clock and policy, tiered ranking (permission-gated urgent, prolonged wait, score with appointment bonus), patient exclusivity, multi-test smart routing, resource compatibility, dependencies, 15-minute appointment grace, 10-minute called-resource reservation/no-show hold, retained requeue credit, lazy `reconcile(operationalNow)`, deterministic ETA range E1–E11, and transparent explanations with ranked candidates. Never make clinical urgency decisions with software or AI.

Build the deterministic fictional dataset (500 patients/visits, 350 appointment, 150 walk-in, 12 doctors, 8 stations, 10 service types) with day-start and midday snapshots, isolated resettable scenario fixtures, and a seed script that refuses to run against production. Never use real patient data.

After the engine and tests, build database-backed workflows with Clerk authentication, deny-by-default routing, database-sourced roles and object-level checks, explicit `canAssignUrgency` permission, time-limited `demoReviewer` access restricted to demo data, optimistic-concurrency transactional approval, dual-time EventLog (`occurredAt` operational + `recordedAt` wall-clock), DecisionSnapshot audit logging, the reception Live Queue, and then in priority order: Chaos Panel (DEMO_MODE-gated and manager/demo-reviewer scoped), simulated clock stored in the database, manager insights with avoidable idle minutes, and the hardened token-protected read-only patient status page. FIFO comparison is bonus work using an in-memory deterministic simulator with identical inputs for both policies and a pre-registered hypothesis. Never fabricate results.

Nothing may be hardcoded: no secrets, URLs, IDs, role-by-email checks, magic numbers in the engine, or fake metrics. Add security headers, strict Zod validation, safe error shape, rate limiting, Origin checks, append-only audit logging, scripts/check-hardcoding, gitleaks, the CI pipeline and the security/permission tests. Do not add a role switcher or any auth bypass to a deployed build.

Run actual Prisma validation/migrations, seed and capacity report, Vitest (including ETA/time-domain/security cases), type check, lint, scoped hardcoding check, production build and npm audit. Fix errors, record exact outcomes and remaining limitations. Do not claim anything passed unless it was executed. Do not claim the app is "secure" or "production ready"; document verified controls and limitations in docs/security.md.

Keep docs/build-status.md updated. Follow Section 20: commit directly to `main` after verified milestones, use genuine Conventional Commits, inspect staged diffs, never rewrite history, never commit secrets and never push without explicit authorization. At each phase explain design decisions and list commands and results. Keep the implementation small, complete and easy for me to explain in a technical interview.

Apply Section 27 from the beginning: maintain INTERVIEW_GUIDE.md, docs/learning-notes.md and docs/decision-log.md as the code evolves. For every meaningful feature, teach me in simple Hinglish what problem it solves and how the real code works; then provide a short natural English answer I can use in an interview. Map explanations to real file paths, function names, API routes, database entities and tests. Update status labels honestly (implemented / partial / planned / unverified). Include architecture and data-flow diagrams that match the actual repository, likely interviewer questions with grounded answers, trade-offs, edge cases, a code-tour checklist and short practice questions. Never invent a feature, metric, test result or code path. Do not pause implementation waiting for me to answer practice questions; include them in the phase briefing so I can study alongside development.

Apply the visual quality requirements in Section 25.
```

---

# 25. Visual Quality Requirements — Strict

Act as a Senior Product Designer and Design Systems Engineer. The application must look and feel like a premium, production-quality SaaS product. Do not generate a generic admin dashboard or a basic AI-generated template.

## 25.1 Design direction

Premium healthcare operations SaaS; light theme with clean white surfaces; deep navy sidebar; restrained blue and teal accents; DM Sans or Inter typography; consistent spacing and type scale; professional charts; elegant tables and filters; consistent iconography; clear visual hierarchy; subtle shadows and borders; responsive desktop and mobile layouts.

## 25.2 Important UI requirements

1. Design each major screen intentionally.
2. Create a reusable design system before building all pages.
3. Use consistent buttons, cards, tables, dialogs and badges.
4. Give the Live Queue the highest visual priority.
5. Make "Why this patient next?" visually prominent.
6. Make Chaos Panel interactions easy to understand.
7. Build a polished patient-facing mobile experience.
8. Use realistic seeded data, not placeholder content.
9. Add loading, empty, success and error states.
10. Ensure all primary buttons and navigation actually work.

## 25.3 Visual QA

Run the application locally; inspect every major screen at desktop and mobile widths; fix overflow, inconsistent spacing and typography; check contrast and readability; remove placeholder sections and dead buttons; review screenshots and improve weak screens. Do not declare the UI complete after the first implementation. The final UI should be polished enough to present to a client and demonstrate in a technical interview.

---

# 26. Final Guidance to the Candidate

The strongest submission is not the one with the most screens. It is the one where you can clearly explain:

1. Why this is a multi-resource flow problem rather than a single FIFO list.
2. How a task becomes eligible, and why the patient is a constrained resource.
3. How tiers, appointments, aging and staff-assigned urgency interact.
4. Why a recommendation is safe to approve for a specific resource, and how concurrency is controlled.
5. How the system reacts to doctor delay, equipment failure, no-show and multi-test dependencies.
6. How the engine is tested with a deterministic clock and policy.
7. How the public link, roles and demo endpoints are protected, and what is not protected.
8. Which metrics came from the actual simulation and what they do and do not prove.

Use Antigravity to accelerate implementation, but review and understand every important function. The technical discussion may ask you to modify the system live; use `docs/change-playbook.md` to prepare.

**FlowDesk positioning:** "It is not a token queue. It is an explainable patient-flow orchestrator that coordinates patients, services and available resources, while keeping staff in control."

---

---

# 27. Interview Readiness & Explain-as-you-build System — Required

This section is part of the build requirements, not optional documentation polish. The goal is for the candidate to understand FlowDesk while it is being built, explain the real implementation clearly, answer follow-up questions and make a small live change during an interview.

## 27.1 Required learning artefacts

Maintain these files from the first implementation phase and update them whenever the corresponding code changes:

1. **`/INTERVIEW_GUIDE.md`** — the candidate's main study guide. It must explain the product, problem framing, architecture, complete patient-task flow, queue algorithm, ETA, database, security, tests, trade-offs, demo story and interview questions. Write explanations in easy English, with short Hinglish explanations where they help the candidate understand the concept. Include short answers that sound natural when spoken; do not make them sound memorised or inflated.
2. **`/docs/learning-notes.md`** — a running, beginner-friendly learning journal. For each meaningful feature, explain: (a) the problem in everyday language, (b) how it works in this repository, (c) the important code path and symbols, (d) why the approach was selected, (e) an edge case, (f) the relevant test and its actual result, and (g) a 2–4 sentence English explanation to practise. Define technical terms the first time they appear.
3. **`/docs/decision-log.md`** — concise architecture decision records. Each record includes context/problem, realistic options considered, chosen option, why it fits this assessment, trade-off/limitation, status (proposed / implemented / verified / superseded), and links to the actual code/tests. Never record a decision as implemented until verified.
4. **`/docs/build-status.md`** — link completed features to the relevant learning-note and interview-guide section so the candidate can move from a feature in the app to its explanation.

Do not create a second, conflicting specification. `PRODUCT_PRD.md` remains the product/build requirements source; learning artefacts describe what was actually built and what the candidate learned.

## 27.2 Teach every feature in two layers

For each meaningful vertical slice, explain it in this order:

- **Hinglish understanding:** a simple, direct explanation of what the feature does and why it exists. Use an everyday analogy only when it clarifies the concept.
- **Interview English:** a concise, natural answer the candidate can say aloud. Prefer first-person wording only for decisions or work the candidate actually reviewed, understood or performed. Do not imply sole manual authorship of AI-generated code.
- **Real code tour:** exact repository paths and important exported functions/classes, route handlers, schema models and test names. Describe the real request/data flow from UI to API/service/engine/database and back. No invented line numbers; symbols and paths are more stable.
- **Why this design:** the selected approach, one credible alternative, and the trade-off. Distinguish a deliberate assessment simplification from a general best practice.
- **Failure/edge case:** at least one case the feature handles, and one known case it does not handle.
- **Proof:** the test or manual scenario that demonstrates it. State the exact command and actual pass/fail result. If no test exists, say so and add it to the gap list.
- **Practice:** one question for the candidate to answer in their own words, followed by a suggested answer or key points. Do not block implementation waiting for a response.

Keep each phase briefing focused. Do not dump the whole codebase or unexplained jargon on the candidate.

## 27.3 Required interview explanation structure

The guide must prepare the candidate to explain FlowDesk in this order:

1. **Problem:** a diagnostic centre has appointments and walk-ins, multiple tests, resource capability constraints, dependencies and disruptions. One FIFO list cannot represent all of that.
2. **Product idea:** FlowDesk coordinates patient, service task and compatible resource; it recommends the next action and explains why, while staff retain approval and override responsibility.
3. **Decision flow:** first determine eligibility; only then rank eligible tasks; select a compatible resource; return reason codes and ranked candidates; ask authorised staff to approve; revalidate inside the transaction before persistence.
4. **System design:** explain the actual modular monolith and the boundaries between presentation, API/auth/validation, application services, pure TypeScript engine, persistence and clock/configuration.
5. **Reliability:** explain patient exclusivity, task dependencies, the called-resource hold, optimistic concurrency, idempotent lazy reconciliation and deterministic time injection.
6. **Communication:** explain ETA as a range, limited-history note and explicit unavailable state rather than a guaranteed point estimate.
7. **Safety/security:** explain human-assigned urgency, explicit permission, audit history, server-side role checks, demo gating, public token minimisation and the limits of the implemented controls.
8. **Evidence and limits:** show actual tests, actual scenarios, actual metrics on fictional data, known limitations and what would be done next.

## 27.4 Project-specific topics the candidate must be able to teach back

Prepare simple explanations and real code tours for all of these topics when implemented:

- Why this is a resource-aware scheduling problem, not just FIFO.
- Patient, visit, service task, dependency and resource: how they differ.
- Eligibility gate versus priority ranking, and why the order matters.
- Tier 0 authorised urgency, Tier 1 prolonged wait (90-minute initial threshold), Tier 2 effective wait plus the in-window appointment bonus; deterministic tie-breakers.
- Why a doctor/manager role alone does not grant urgency permission and why reception cannot assign urgency.
- Why a blocked urgent task cannot bypass compatibility or dependencies.
- Why one patient cannot be CALLED/IN_PROGRESS in two places simultaneously.
- How multi-test routing works and why consultation can remain blocked.
- How the 10-minute no-show hold reserves a resource and how a returning patient receives limited retained wait credit.
- How a doctor delay or station outage affects allocation, and why reassignment needs human approval.
- How the engine estimates an ETA range, handles limited duration history and returns unavailable when no compatible resource has a known finite availability.
- Why operational simulated time and real wall-clock time are separate.
- Why `reconcile(operationalNow)` is lazy and idempotent for serverless hosting.
- How optimistic concurrency prevents two stale approvals from allocating the same resource/task.
- How DecisionSnapshot and audit events preserve what the system knew at approval time.
- Why the architecture uses a modular monolith and a pure TypeScript engine.
- How Prisma/PostgreSQL, Clerk, Zod and Vitest are used in the actual project (only explain a technology if it is genuinely present in the code).
- Which automated tests exist, what they prove and what they do not prove.
- What is deliberately out of scope and why (diagnosis, automated triage, real patient records, dual-resource tasks, external notifications and other non-goals from Section 2.5).

## 27.5 Architecture and data-flow diagrams

Keep diagrams in sync with actual implementation. Include:

- One high-level architecture diagram showing browser/UI → route handler → authentication/validation → application service → pure engine/repository → PostgreSQL, plus the public status read path.
- One recommendation sequence diagram showing candidate retrieval, reconciliation, eligibility, ranking, explanation, staff approval, transactional re-check and DecisionSnapshot/audit write.
- One ER diagram showing the actual database entities/relationships and important constraints.
- One patient workflow/state diagram covering BLOCKED, WAITING/READY, CALLED, IN_PROGRESS, COMPLETED and the NO_SHOW/CANCELLED branches.

Never leave a planned component in a diagram that is not implemented without marking it clearly as planned or partial. Prefer Mermaid source committed as text so it can be reviewed.

## 27.6 Interview answer bank and speaking practice

`INTERVIEW_GUIDE.md` must contain:

- A 20-second product introduction and a 60–90-second project pitch.
- A 3–5-minute walkthrough script tied to screens and scenarios that actually exist.
- A technical deep-dive answer (2–3 minutes) on the queue engine.
- At least 20 project-specific interview questions with concise, grounded answer points; include architecture, TypeScript, APIs, database, algorithm, concurrency, testing, security, performance, trade-offs and future scaling.
- At least 5 “why did you choose this instead of that?” questions.
- A “what I would improve next” answer that is realistic and prioritised.
- A “what did AI help with, and what did you personally review?” answer that is honest and consistent with the candidate's actual involvement.
- A code-tour checklist: the candidate should open the actual engine entry point, one API route, one application service, Prisma schema, one test file and one UI screen and explain the path without guessing.
- A live-change practice exercise based on `docs/change-playbook.md`, with the exact file/test to inspect after implementation.

Answers should use a clear pattern: **context → decision → reason → trade-off → evidence**. Do not claim the solution is production-ready, certified, bug-free, independently penetration-tested or clinically validated. Do not invent before/after improvements, percentages, wait-time reductions, benchmark results, user feedback or test counts.

## 27.7 Truth and candidate ownership rules

Use one of these status labels consistently: **PLANNED**, **IN PROGRESS**, **IMPLEMENTED**, **VERIFIED**, **PARTIAL**, **NOT IMPLEMENTED**. `VERIFIED` requires an executed test or repeatable manual check recorded in `docs/build-status.md`.

- Keep a clear separation between the product design in this PRD and the code that exists today.
- Update the guide after every material code change; remove stale explanations.
- If the implementation differs from the PRD, document the difference and its reason in the decision log and build status.
- Never invent paths, symbols, API routes, DB columns, test names, output or metrics.
- Never teach the candidate to say “I built everything myself” when AI tools generated portions of the code. Teach them to explain how they used the tool, reviewed the implementation, tested it and took ownership of the decisions they can defend.
- The candidate should practise explaining concepts in their own words; the guide is a study aid, not a script to recite blindly.

## 27.8 Final interview readiness gate

Before declaring the project interview-ready, ask the candidate to be able to:

- Give a clear 60–90-second pitch without reading.
- Draw the architecture and explain one request path end to end.
- Explain eligibility versus ranking with one concrete example.
- Trace one patient with multiple tests through the state machine.
- Explain one concurrency risk and how the implementation handles it.
- Explain how an ETA range is calculated and when it is unavailable.
- Open and explain the engine, one API/service path, the schema and a relevant test.
- Demonstrate one operational disruption and explain the resulting queue change.
- State at least three limitations and one sensible next improvement.
- Distinguish implemented, tested and unverified work honestly.

If the app is not yet built or any item is not met, mark interview readiness as **IN PROGRESS**, list the gaps and provide focused study/practice material. Do not imply that the candidate has mastered a topic merely because a document was generated.


**End of PRODUCT_PRD.md (Version 3.2 — interview-readiness edition).**
