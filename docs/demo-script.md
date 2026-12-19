# FlowDesk — 3–5 Minute Demo Recording Script

> Run `npm run seed:day-start` (or click **Reset Day-Start (08:00)** inside Chaos Panel) right before recording so every timestamp and count starts cleanly.

| Time | Screen / Action | What to Show & Say |
|---|---|---|
| **0:00–0:25** | `/` → `/login` | Sign in as **Vikram Seth (Manager — Clinical Urgency)** (`canAssignUrgency=true`). Explain briefly: *"This dev selector exists only when `NODE_ENV=development` and `DEV_AUTH_STUB=true`; startup rejects it in production."* |
| **0:25–0:55** | `/overview` | Show real DB KPIs (`500` visits, `12` doctors, `8` stations, `10` services, `08:00 IST SIMULATED` badge) and queue depth chart. |
| **0:55–1:40** | `/queue` | Highlight a compatible resource and the **"Why This Patient Next?"** panel: Stage A eligibility passed, Stage B minute-unit tier & score breakdown, runner-up comparison, and policy hash. Click **Approve & Call Next** and note the persisted `DecisionSnapshot` + optimistic concurrency protection (`409` on stale conflict). |
| **1:40–2:15** | `/chaos` → `/queue` | Click **Add 15 Arrivals** (burst) and **Add Multi-Test Visit**. Show queue count jumping immediately with zero lost tasks. |
| **2:15–2:50** | `/chaos` or `/queue` | Trigger **Urgent Case** with a mandatory reason (remind viewer: only `DOCTOR`/`MANAGER` with `canAssignUrgency=true` can do this). Return to `/queue` and show Tier 0 jumping ahead and explaining why. |
| **2:50–3:30** | `/chaos` → `/resources` | Click **Delay DOC-03** (45m) and **Take USG-1 Offline** (60m). Open `/resources`, point out impacted task counts, and open **Propose Reroute** showing `Ultrasound 2` as a compatible alternative needing human approval. |
| **3:30–4:05** | `/patients` → `/s/[token]` | Click **Status Link** on a multi-test visit, open the mobile-friendly preview (`/s/[token]`), and point out: opaque visit ref, ETA **range** labelled as estimate, plain next-step direction, zero PII (no name, phone, or urgency reason). |
| **4:05–4:45** | `/chaos` → `/insights` → `/activity` | Advance the simulated clock `+30 min` twice (tokens remain valid!). Open `/insights` to show **Avoidable Idle Minutes** stacked chart + rule-based suggestions + **Run Comparison** (report honestly: `maxWait` drops `142 → 136`, while `>=90m` rises `156 → 201`!). Finish on `/activity` expanding a `DecisionSnapshot` showing both simulated `occurredAt` and real wall-clock `recordedAt`. |
