# FlowDesk — Configuration Reference

All scheduling parameters live in `src/lib/engine/policy.ts` as the Zod-validated `DEFAULT_SCHEDULING_POLICY` (`policyVersion: "v1.0.0"`). Optional audited overrides can be stored in PostgreSQL `PolicyConfig` (`key = "active"`). None of these values represent clinical standards — they are fictional operational assumptions.

| Setting | Default | Meaning | Who Can Change |
|---|---:|---|---|
| `earlyAppointmentWindowMinutes` | `15` | Minutes before slot when an appointment becomes normally eligible | Manager (via audited `PolicyConfig`) |
| `appointmentGraceMinutes` | `15` | Minutes after slot before a late arrival converts to walk-in priority | Manager |
| `appointmentBonusMinutes` | `20` | Extra minutes added to Tier 2 score for on-time in-window appointments | Manager |
| `walkInAgingFlagMinutes` | `45` | Visual/filter aging watch marker for walk-ins / late-converted visits | Manager |
| `prolongedWaitTierMinutes` | `90` | `effectiveWait` threshold promoting a task into Tier 1 (anti-starvation) | Manager |
| `noShowHoldMinutes` | `10` | Operational-time hold reserving the resource after calling a patient | Manager |
| `noShowRetainedCreditRatio` | `0.5` | Fraction of prior eligible wait retained on requeue after a no-show | Manager |
| `noShowRetainedCreditCapMinutes` | `30` | Maximum retained no-show credit (minutes) | Manager |
| `displacementCreditPerEventMinutes` | `5` | Credit added per confirmed urgent insertion displacing a waiting task | Manager |
| `displacementCreditCapMinutes` | `15` | Maximum cumulative urgent displacement credit (minutes) | Manager |
| `rollingDurationWindow` | `5` | Recent completed tasks averaged for ETA duration estimate | Manager |
| `rollingDurationMinSamples` | `3` | Minimum samples required before leaving configured fallback duration | Manager |
| `etaMinBufferMinutes` | `5` | Minimum half-width buffer around expected wait (minutes) | Manager |
| `etaBufferRatio` | `0.25` | Proportional buffer when historical sample count is sufficient | Manager |
| `etaLimitedHistoryBufferRatio` | `0.40` | Wider buffer when falling back to configured duration | Manager |
| `etaRoundingMinutes` | `5` | Rounding step for lower (floor) and upper (ceil) ETA bounds | Manager |
| `etaMinRemainingMinutes` | `5` | Minimum assumed remaining duration for an in-progress or overrun task | Manager |

## Environment Validation (`src/lib/env.ts`)
- Sole authorized `process.env` reader under `src/` (enforced by `scripts/check-hardcoding.ts`).
- Fails fast naming missing/invalid variable **names** only — never logs secret values.
- Rejects `DEV_AUTH_STUB=true` when `NODE_ENV !== "development"` and rejects `FAKE_`/`EXAMPLE_` placeholders in production.
