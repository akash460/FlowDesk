# FlowDesk — Learning Notes (Explain-as-You-Build Journal)

Har completed phase ke baad yahan simple Hinglish explanation + interview-ready English + actual code paths + edge cases + verified tests add kiye jayenge.

---

## Phase 0 — Audit & Planning (`VERIFIED`)

### Everyday Problem
Koi bhi project code likhne se pehle requirements aur constraints ko clear samajhna zaroori hota hai. Is assessment mein do sources hain: `The-Intelligent-Queue.pdf` (mandatory rules) aur `PRODUCT_PRD .md` (detailed implementation blueprint).

### Hinglish Understanding
Humne poora PDF (11 pages) aur poora PRD (1426 lines) padha, repo check kiya (sirf ye 2 files thin, git init nahi hua tha), aur local tools dekhe (Node 24, npm 11, PostgreSQL 16 installed via Homebrew). Fir `main` branch par git start kiya aur plan banaya: sabse pehle foundation + capacity check + pure queue engine aur tests, fir backend/security, fir UI/Chaos Panel/status page/insights. Isse "pretty UI with weak logic" wali mistake avoid hoti hai.

### Interview-Ready English
"Before writing code, I audited both the assessment brief and the detailed PRD, checked the local environment, initialized Git on `main`, and mapped out a phased plan prioritized around P0 correctness: database integrity and capacity sanity check first, then a pure deterministic TypeScript scheduling engine with unit tests, followed by transactional APIs with server-side authorization, and finally the UI and operational disruption tools."

### Actual Files & Status
- `docs/implementation-plan.md` (`VERIFIED`)
- `docs/build-status.md` (`VERIFIED`)
- `docs/decision-log.md` (`VERIFIED`)
- `INTERVIEW_GUIDE.md` (`IN PROGRESS` — evolving with each phase)
- `.gitignore` (`VERIFIED`)

### Important Edge Case Discovered
Workspace mein `PRODUCT_PRD .md` filename mein `.md` se pehle ek space hai, aur Clerk/Neon credentials abhi repo mein nahi hain. Humne existing file rename nahi ki (user file preserve ki) aur local PostgreSQL 16 + strictly dev-only auth stub strategy document ki (jise production build `src/lib/env.ts` ke through reject karega).

### Practice Question
**Q:** Why start with a pure scheduling engine and capacity check before building the dashboard UI?
**Suggested answer points:** First, the assessment weights problem understanding, solution design, and reliability higher than decoration. Second, without checking demand-to-capacity ratio (target ~80–95%), your sample data is either empty (FIFO and FlowDesk look identical) or permanently broken (every wait blows up). Third, a pure engine can be unit-tested deterministically without database mocks or slow browser flows.

---

## Phase 1 — Foundation, Dual Clock, Database & Capacity Check (`VERIFIED`)

### Everyday Problem
Agar database design kamzor ho, secrets code mein hardcoded hon, ya fake data poorly calibrated ho, to achha algorithm bhi fail ho jata hai. Phase 1 ne mazboot neev (foundation) banayi hai.

### Hinglish Understanding
1. **Validated config (`src/lib/env.ts`):** Sirf yahi file `process.env` padhti hai. Koi required variable missing ho to app startup par hi fail hota hai, aur sirf variable ka NAAM batata hai, secret VALUE kabhi leak nahi karta. `DEV_AUTH_STUB=true` sirf `NODE_ENV=development` mein allowed hai.
2. **Dual Time Domains (`src/lib/clock/index.ts`):** `resolveOperationalNow()` demo mein simulated time deta hai (queue/wait/ETA/no-show ke liye), jabki `wallClockNow()` hamesha asli server UTC time deta hai (audit `recordedAt`, token expiry, reviewer expiry, rate limiting ke liye).
3. **Database Integrity (`prisma/schema.prisma` + SQL migration):** Unified `Resource` table 12 doctors aur 8 stations store karti hai; `ResourceCapability` batata hai kaun sa resource kaun sa test kar sakta hai. Migration SQL mein 3 PostgreSQL **partial unique indexes** add kiye gaye hain jo DB level par guarantee karte hain ki ek waqt par ek resource, ek step, aur **ek patient** ka sirf ek hi `RESERVED`/`ACTIVE` assignment ho sakta hai. Plus `EventLog` par trigger laga hai jo `UPDATE` ko hamesha block karta hai aur non-demo rows ko `DELETE` karne se rokta hai.
4. **Capacity Sanity Check (`scripts/capacity-check.ts`):** First attempt mein STATION demand **155%** aa rahi thi (USG overloaded tha!). Humne realistically lab draw times aur bundle mix calibrate kiya — ab STATION **90.7%** (morning peak **127.0%**) aur DOCTOR **91.4%** (morning peak **143.7%**) hain, dono 80–95% target ke andar!

### Interview-Ready English
"In Phase 1, I established fail-fast validated configuration in `src/lib/env.ts`, separated operational time from wall-clock time in `src/lib/clock/index.ts`, added a hardcoding/secret scanner (`scripts/check-hardcoding.ts`) with positive/negative fixture tests, and built a PostgreSQL schema with defense-in-depth constraints—including partial unique indexes that guarantee resource, step, and patient exclusivity at the database level plus an immutability trigger on `EventLog`. Before seeding, I ran a capacity sanity check that caught a 155% station overload on the first draft; recalibrating the fictional test durations and bundle mix brought full-day offered demand to 90.7% (stations) and 91.4% (doctors) with realistic >125% morning peaks."

### Actual Files & Proof
- Config & Hygiene: `src/lib/env.ts`, `src/lib/clock/index.ts`, `src/lib/logger.ts`, `src/lib/security/headers.ts`, `src/lib/engine/policy.ts`, `scripts/check-hardcoding.ts`, `.env.example`, `.gitleaks.toml`
- Database & Seed: `prisma/schema.prisma`, `prisma/migrations/20261219191603_init_flowdesk_schema/migration.sql`, `prisma/seed-data.ts`, `prisma/seed.ts`, `docs/simulation-evidence.md`
- Tests passed: `npm run test:unit` (13/13: `env.test.ts` 4, `clock.test.ts` 3, `check-hardcoding.test.ts` 6), `npx prisma validate`, `npx prisma migrate deploy` (dev + test), `npm run seed:day-start` (idempotent x2), `npm run check:hardcoding` (0 violations), `npm run typecheck`, `npm run lint`.

### Edge Case & Limitation
- `seed.ts` refuses to run when `NODE_ENV=production` or `SEED_ENVIRONMENT_MARKER=production` unless both `ALLOW_SEED=true` and `--confirm-production-seed` are explicitly passed.
- Local PostgreSQL 16 works for dev/test; Neon TLS (`sslmode=require`) and real Clerk keys are documented for deployed environments but not exercised against cloud accounts yet.

### Practice Question
**Q:** Why add partial unique indexes on `ResourceAssignment` if our TypeScript engine already checks patient exclusivity?
**Suggested answer points:** Engine checks run on a snapshot before the database write. Under concurrent requests, two transactions could both pass the in-memory check. PostgreSQL partial unique indexes (`WHERE state IN ('RESERVED', 'ACTIVE')`) act as an atomic backstop that guarantees a patient, step, or resource can never have two concurrent active assignments.

---

## Phase 2 — Pure Scheduling Engine, ETA E1–E11 & Simulator (`VERIFIED`)

### Everyday Problem
Diagnostic centre ka asli "dimag" yahi engine hai: agar galat patient ko call kiya (blocked test, incompatible station, ya already kisi aur room mein), to poora operations toot jata hai.

### Hinglish Understanding
Humne engine ko **pure TypeScript** (`src/lib/engine/`) mein banaya — zero React, zero Prisma, zero Clerk, zero `Date.now()`, zero `process.env`.
- **Stage A (`eligibility.ts`):** Hard checks (visit checked-in, patient present, patient kisi aur room mein busy nahi, dependencies done, resource compatible + available + not reserved, appointment early/late rule).
- **Stage B (`ranking.ts`):** Sirf eligible tasks ko rank karo — Tier 0 (staff urgent), Tier 1 (`effectiveWait >= 90 min`), Tier 2 (`effectiveWait + 20m bonus` if on-time appointment). Tie-breakers: check-in → appointment → task ID.
- **ETA (`eta.ts`):** Greedy list simulation se honest time range (`0–5`, `20–40`, etc.), limited history (<3 samples → `40%` buffer), ya explicit `RESOURCE_UNAVAILABLE` / `DEPENDENCY_ETA_UNAVAILABLE`.
- **Smart Routing (`routing.ts`):** Multi-test patient ko pehle wo test bhejo jiska compatible resource free ya shortest wait par ho (tie-break: longer duration).
- **Lazy Reconcile (`reconcile.ts`):** Serverless-safe idempotent function — 10-min no-show hold expire hone par `NO_SHOW` aur resource reservation release atomically.
- **FIFO vs FlowDesk Simulator (`simulator.ts`):** Pure in-memory run on 500 patients / 1,139 tasks. **Honest result:** max wait `142 → 136 min` (-6 min), par `>=90 min` waits `156 → 201` (+45) — kyunki morning surge mein 70% appointments ko `+20m` bonus dene se walk-ins zyada der Tier 2 mein wait karke Tier 1 wall ko hit karti hain!

### Interview-Ready English
"The scheduling engine under `src/lib/engine/` is pure, deterministic TypeScript with injected `nowMs` and `policy`. It enforces two-stage scheduling: hard eligibility filtering first (including patient exclusivity, resource compatibility, dependencies, and appointment timing), followed by transparent minute-unit tiers and deterministic tie-breakers. Explanations in `explain.ts` are derived strictly from the winning and runner-up structured records. The same pure engine powers exact ETA range estimation (verified against vectors E1–E11), multi-test smart routing, idempotent lazy reconciliation, and an in-memory 500-patient FIFO vs FlowDesk simulator."

### Actual Files & Proof
- `src/lib/engine/{types,policy,eligibility,ranking,explain,eta,routing,reconcile,simulator,index}.ts`
- `scripts/run-comparison.ts`, `docs/simulation-evidence.md`
- Verified via `npm run test:unit` (43/43 passing: `engine.test.ts` 16, `eta.test.ts` 12, `simulator.test.ts` 2, `clock.test.ts` 3, `env.test.ts` 4, `check-hardcoding.test.ts` 6).

### Practice Question
**Q:** Why did FlowDesk reduce maximum wait from 142 to 136 minutes yet increase the count of waits >= 90 minutes from 156 to 201 in our simulation?
**Suggested answer points:** Giving 70% of visits a 20-minute appointment bonus during a >125% morning surge delays walk-ins within Tier 2 until more of them cross the 90-minute threshold; once in Tier 1, anti-starvation prevents the absolute tail from reaching 142 minutes. Reporting that honestly highlights a real policy-tuning trade-off.

---

## Phase 3 — Backend APIs, Auth, Optimistic Concurrency & Security (`VERIFIED`)

### Everyday Problem
Agar API routes mein role check na ho, ya do receptionists ek saath same patient ko call kar dein, ya public status link se patient ka naam/phone leak ho jaye, to clinic ka system unsafe aur unreliable ho jata hai.

### Hinglish Understanding
1. **DB-backed Authorization (`src/lib/auth/index.ts`):** Role kabhi browser body ya header se nahi liya jata — hamesha PostgreSQL `StaffUser` table se read hota hai. Missing row, `active=false`, ya wall-clock expired `accessExpiresAt` → `403`. `canAssignUrgency` sirf `DOCTOR`/`MANAGER` ke liye valid hai (receptionist kabhi nahi!), aur Manager apne aap ko ye permission grant nahi kar sakta.
2. **Optimistic Concurrency + DecisionSnapshot (`src/server/services/queueService.ts`):** `approveAndCallNext()` transaction ke andar eligibility dubara check karta hai aur `WHERE id = ? AND version = ?` se update karta hai. Agar 2 receptionists ek saath click karein to sirf **1 jeetega (`200`)** aur dusra **`409 Conflict`** paayega! Aur approve hote hi top-5 candidates ka `DecisionSnapshot` append-only `EventLog` mein save hota hai.
3. **Hardened Public Status Token (`src/lib/security/tokens.ts`, `rateLimit.ts`, `/api/public/status`):** Raw 32-byte token sirf issue time par dikhta hai; DB mein sirf `HMAC-SHA256(token, PUBLIC_TOKEN_PEPPER)` save hota hai. Expiry real `wallClockNow()` se check hoti hai, invalid/expired/revoked par identical `404` milta hai, aur response mein sirf strict allowlist fields (`publicRef`, `stage`, `etaDisplay`, `nextStepInstruction`, `updatedAt`) hoti hain — zero PII!
4. **Demo Gating:** `DEMO_MODE=false` hone par saare `/api/simulation/*` endpoints **`404`** return karte hain (koi hidden backdoor surface nahi).

### Interview-Ready English
"In Phase 3, I wired the pure engine into transactional PostgreSQL services and thin Next.js route handlers. Every protected handler loads the actor from PostgreSQL rather than trusting request data, enforces object-level doctor scoping, separates `canAssignUrgency` from operational roles, and blocks self-grants. Queue approvals revalidate eligibility inside a transaction using optimistic `version` checks backed by partial unique indexes, verified by a concurrent double-approval test returning exactly one success and one 409. Public patient status links store only HMAC-SHA256 hashes, enforce wall-clock DB-backed rate limits and expiry, and expose a strict non-PII field allowlist."

### Actual Files & Proof
- Auth & Security: `src/middleware.ts`, `src/lib/auth/index.ts`, `src/lib/security/{tokens,http,rateLimit,headers}.ts`, `src/lib/validation/schemas.ts`
- Services: `src/server/domain-mappers.ts`, `src/server/services/{clockService,reconcileService,patientVisitService,queueService,resourceService,simulationService,insightsService}.ts`
- Routes: 27 Route Handlers under `src/app/api/**`
- Verified via `npm run test:integration` (2/2 passing) and `npm run test:security` (6/6 passing) against real PostgreSQL `flowdesk_test`.

### Practice Question
**Q:** Why return HTTP 404 (not 403) when `DEMO_MODE=false` on `/api/simulation/*`, and why return an identical 404 for invalid, expired, and revoked public tokens?
**Suggested answer points:** Returning 404 when a feature is disabled avoids advertising that simulation endpoints exist in production. Returning an identical generic 404 for invalid, expired, and revoked status tokens prevents enumeration attacks that could reveal whether a token ever existed.

---

## Phases 4, 5 & 6 — UI Design System, Scenarios, Insights, Status Page & QA (`VERIFIED`)

### Everyday Problem
Backend engine kitna bhi solid ho, receptionist ko clear screen aur plain-English reason chahiye ("is patient ko abhi kyun call karoon?"), manager ko bottleneck visibility chahiye, aur patient ko apne phone par privacy-safe status link chahiye.

### Hinglish Understanding
1. **Design System & AppShell (`src/components/ui/*`, `AppShell.tsx`):** Clean healthcare SaaS light theme — white cards, soft `#f6f8fb` canvas, deep navy `#0f172a` sidebar, cobalt blue primary, teal secondary, self-hosted DM Sans font (`@fontsource/dm-sans`, no Google CDN leak!).
2. **Live Queue (`src/app/(app)/queue/page.tsx`):** Signature **"Why This Patient Next?"** panel dikhata hai Stage A checks, Stage B minute-unit breakdown, policy hash, runner-up comparison, aur **Approve & Call Next** button (409 conflict par auto-refresh!).
3. **Chaos Panel (`/chaos`), Insights (`/insights`), Public Status (`/s/[token]`):** Har disruption real DB records mutate karta hai; Manager Insights stacked chart **Avoidable Idle Minutes** real EventLog/step timestamps se calculate karta hai; aur `/s/[token]` mobile-first view sirf non-PII allowlist fields dikhata hai.
4. **Honest QA:** `next build` (37/37 routes), `typecheck`, `lint`, `check:hardcoding` (0 violations), client bundle secret scan (0 leaks), aur `npm audit --omit=dev` (7 major-upgrade advisories honestly documented — blind `--force` nahi chalaya).

### Interview-Ready English
"For Phases 4 through 6, I built a responsive healthcare-operations UI using Next.js 15, Tailwind CSS v4, self-hosted DM Sans, Lucide icons, and Recharts. Every screen consumes real REST endpoints with loading, empty, error, and 409-conflict states—no fake metrics or dead buttons. I closed with CI configuration, threat modeling, operations runbook, a live-change playbook, and honest documentation of the runtime `npm audit` findings and external Clerk/Neon credential gaps."

### Practice Question
**Q:** Why did we self-host DM Sans with `@fontsource/dm-sans` instead of pulling Google Fonts at runtime?
**Suggested answer points:** First, it keeps `font-src 'self'` tight under CSP with zero third-party requests or trackers. Second, `next build` succeeds deterministically even in offline/sandboxed CI environments.
