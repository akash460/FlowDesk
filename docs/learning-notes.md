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
