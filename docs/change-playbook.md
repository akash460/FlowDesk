# FlowDesk — Live-Change Playbook (Interview Prep)

Prepared for the live technical discussion described in `The-Intelligent-Queue.pdf` p.11 (*"adapt their implementation to a new requirement"*). Every file path and symbol below matches the actual repository.

---

## Change 1: Add Per-Test-Type Priority (e.g., X-Ray gets +10 min within Tier 2)

1. **Policy (`src/lib/engine/policy.ts`):**
   Add `testTypeBonusMinutes: z.record(z.string(), z.number().min(0).max(120)).default({})` to `schedulingPolicySchema` and `DEFAULT_SCHEDULING_POLICY`.
2. **Engine (`src/lib/engine/ranking.ts`):**
   Add a small rule function `testTypeBonusRule: RankingRule` to `RANKING_RULES` that adds `ctx.policy.testTypeBonusMinutes[ctx.task.testTypeCode] ?? 0` inside Tier 2 (leaving Tier 0/1 hard gates untouched).
3. **Explainability (`src/lib/engine/explain.ts`):**
   Surface the bonus line in `factorLines` derived from `ScoreBreakdown`.
4. **Test (`tests/unit/engine.test.ts`):**
   Verify with default policy (`{}`) ranking is unchanged; with override `{ XRAY: 10 }`, an X-Ray task gains `+10 min` inside Tier 2 without beating a Tier 0 urgent task.

---

## Change 2: Enforce a Doctor Lunch Break (e.g., 13:00–13:30 IST)

Notice `Resource.breakStartMinute` and `Resource.breakEndMinute` **already exist** in `prisma/schema.prisma`, `src/server/domain-mappers.ts`, `src/lib/engine/eligibility.ts` (`RESOURCE_ON_BREAK`), and `src/lib/engine/eta.ts`!
1. **UI / API (`src/app/api/resources/[id]/status/route.ts` & `src/app/(app)/resources/page.tsx`):**
   Add a dedicated Manager action to edit `breakStartMinute`/`breakEndMinute` validated with Zod `.strict()` (`0 <= start < end <= 1440`), logging `RESOURCE_BREAK_UPDATED` to `EventLog`.
2. **Verify Edge Case:**
   Active `IN_PROGRESS` appointments overlapping the break start are **never** silently dropped; `checkResourceAvailability()` blocks **new** selections during `[breakStartMs, breakEndMs)` and `eta.ts` sets `baseAvailableAtMs = max(baseAvailableAtMs, breakEndMs)`.
3. **Test (`tests/unit/engine.test.ts` & `tests/unit/eta.test.ts`):**
   Confirm `pickNext` returns `RESOURCE_ON_BREAK` at `13:05` and resumes at `13:30`, and ETA pushes expected start past `13:30`.

---

## Change 3: Staff-Set "Fasting Patient" Flag for Blood Tests

*(Must remain an explicit staff-assigned operational flag — never inferred automatically.)*
1. **Schema (`prisma/schema.prisma` + new migration):**
   Add `fasting Boolean @default(false)`, `fastingSetById String?`, `fastingAt DateTime?` to `VisitStep` (or `Visit`).
2. **Engine (`src/lib/engine/types.ts` + `policy.ts` + `ranking.ts`):**
   Add `fasting?: boolean` to `EngineTask` and `fastingBloodTestBonusMinutes` (e.g., `15`) to `policy.ts`. Add `fastingBloodTestRule` in `RANKING_RULES` applying only when `task.fasting === true` AND `["CBC", "GLU", "LIPID"].includes(task.testTypeCode)`.
3. **API & Audit (`src/app/api/queue/steps/[id]/...`):**
   Add a `RECEPTIONIST`/`DOCTOR`/`MANAGER` route logging actor and `occurredAt` in `EventLog`.
4. **Tests (`tests/unit/engine.test.ts`):**
   Verify fasting blood test outranks non-fasting blood test of equal wait inside Tier 2, fasting flag has **zero** effect on `USG`/`XRAY`, and never overrides Tier 0 urgent or hard eligibility checks.
