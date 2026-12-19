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
