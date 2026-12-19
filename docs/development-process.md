# FlowDesk — Iterative Product & Engineering Process

This document tracks **how FlowDesk actually evolved** from the open-ended assessment brief (`The-Intelligent-Queue.pdf`) to a working, tested, human-friendly application — so the candidate can explain the workflow transparently to HR, clients, and technical interviewers.

> **Honesty rule:** Phase 1–2 below reflect the candidate's own reported multi-model specification workflow (prior to repository creation). Phase 3–5 reflect verified Git commits, automated tests, and recorded live browser QA executed in this repository.

---

## 1. End-to-End Multi-Tool Workflow

| Stage | Tool(s) Used | What Happened | Developer Review & Decision |
|---|---|---|---|
| **1. Problem Framing & Initial Architecture** | **ChatGPT** *(candidate-reported)* | Explored the diagnostic-centre brief, broke down the 4 stakeholder pain points, drafted initial scheduling/architecture options, and identified why a simple FIFO list fails. | Evaluated options against the 8-hour assessment scope; rejected microservices and ML prediction as unnecessary complexity. |
| **2. PRD Refinement (5–6 Iterations)** | **Claude** + cross-review with **ChatGPT** *(candidate-reported)* | Drafted, reviewed, rated, and tightened the specification across 5–6 iterations: added two-stage scheduling, `canAssignUrgency` permission separation, dual time domains (`operationalNow` vs `wallClockNow`), exact ETA vectors E1–E11, DB-level partial unique indexes, public token hardening, and the interview-readiness system. | Converged on **`PRODUCT_PRD .md` (Version 3.2)** as the single engineering source of truth while keeping `The-Intelligent-Queue.pdf` as authority for submission scope. |
| **3. Autonomous Engineering Execution** | **Antigravity** *(verified in Git)* | Implemented Phases 0–6 on `main`: foundation & capacity sanity check (`2d3c0a2`), pure scheduling engine & FIFO simulator (`237ca6d`), transactional REST APIs & security matrix (`a6d6240`), UI & docs (`7b43358`). | Preserved existing files; paused and recalibrated dataset when capacity check exposed 155% station overload; reported mixed FIFO vs FlowDesk results honestly (`142→136` max wait, `156→201` waits `≥90m`). |
| **4. Manual Testing & Real Bug Discovery** | **Developer (Brave browser)** + **Live Chrome QA** *(verified)* | Developer tested `/login` directly and hit a real blank-loading freeze (`2d1348d`: production CSP lacked `'unsafe-eval'` needed by Next.js dev HMR). Developer reviewed `/queue` and spotted noisy `"1139 task(s)"` messages (`6be24ea`). Live Chrome QA ran Steps 1–10 + 390px mobile checks and caught button clipping, premature `"Go to ... now"` copy on waiting steps, `/favicon.ico` 404, and prolonged-filter count mismatch (`fde012b`). | Reviewed real screenshots (`recording.mp4`–`recording_5.mp4`), verified every fix with unit/integration/security tests, and left DB reset cleanly at `08:00 AM IST`. |
| **5. UX & Readability Redesign** | **Developer feedback** → **Antigravity** *(this milestone)* | Developer noticed the first UI felt visually heavy (dark sidebar + pitch-black Insights card) and used overly technical copy (`PostgreSQL`, `EventLog`, `Policy hash`, `Tier 2`, `10px` micro-text) unsuitable for non-technical clinic staff/clients. Redesigned to a minimal light sidebar, larger readable type scale (`13px`–`14px` tables), calm chart palette, and plain everyday language across all screens. | Visually re-verified in Chrome across desktop & mobile widths and pushed cleanly to GitHub `main`. |

---

## 2. What Was Tested & Verified (Real Evidence)

- **Automated Unit Tests (`npm run test:unit`):** 43/43 passing — pure engine rules, zero forbidden imports, exact ETA vectors E1–E11, ETA property checks, policy override sensitivity, simulator determinism, `env.ts` fail-fast, dual clock, hardcoding scanner fixtures.
- **Automated Integration Tests (`npm run test:integration`):** 2/2 passing — DAG cycle/self-loop prevention, real concurrent double-approval returning exactly one `200` and one `409` on PostgreSQL, `DecisionSnapshot` dual-timestamp persistence, and blocking outages while a task is `IN_PROGRESS`.
- **Automated Security Tests (`npm run test:security`):** 6/6 passing — missing/deactivated/expired staff rejection, doctor room scoping, urgency permission matrix (incl. receptionist & self-grant blocked), HMAC public status token allowlist + generic 404 + wall-clock rate limit, `DEMO_MODE=false` → 404, Origin CSRF, Zod `.strict()`, CSP prod vs dev assertion, and `EventLog` immutability trigger.
- **Manual & Browser QA:** Full 10-step walkthrough covering all 10 Test Scenarios, room rerouting approval, patient link privacy & revocation, simulated clock advance (+60m without expiring sessions), Insights + FIFO comparison, Activity log snapshots, role isolation across Reception / Ops-Only Manager / Doctor, and mobile viewport (`390px`) inspection.
- **Static & Supply-Chain Hygiene:** `check:hardcoding` (0 violations), `tsc --noEmit` (0 errors), `eslint --max-warnings=0` (0 warnings), `next build` (37/37 routes), `.next/static` secret scan (0 hits), `npm audit --omit=dev` (7 transitive major-upgrade advisories documented honestly in `docs/build-status.md`).

---

## 3. How to Explain AI Usage Clearly in a Client Call or Interview

**Short natural English:**
> "I treated AI tools like a structured engineering team while keeping ownership of every product and technical decision. I started by brainstorming architecture trade-offs with ChatGPT, refined and stress-tested the PRD across 5–6 review iterations with Claude until the rules and edge cases were tight, and used Antigravity to accelerate implementation, tests, and automated browser QA. Just as importantly, I personally tested the running app, flagged the dev CSP hydration freeze, called out noisy engineering copy in the UI, pushed for a simpler light design for non-technical clinic staff, and verified every claim against real test outputs—including the mixed FIFO comparison result."

**Short Hinglish recap (practice ke liye):**
> "Maine AI ko shortcut ki tarah nahi, team ki tarah use kiya — ChatGPT se initial architecture options dekhe, Claude ke saath 5–6 baar review aur improve karke PRD v3.2 lock ki, phir Antigravity se build aur automated tests execute karwaye. Har step par maine khud app chalayi, real UI bugs aur technical language issues pakde, light minimal redesign karwaya, aur sirf wahi numbers aur results report kiye jo actual tests se prove hue."

---

## 4. What Remains for You to Review Personally Before Submitting
- Walk through the redesigned screens once in your own browser (`npm run dev`).
- Record the 3–5 minute demo video following [demo-script.md](demo-script.md).
- Decide whether you want to submit the local reproducible setup or deploy to Vercel + Neon + Clerk (with `DEV_AUTH_STUB="false"`).
- Review [INTERVIEW_GUIDE.md](../INTERVIEW_GUIDE.md) and practice one live change from [change-playbook.md](change-playbook.md).
