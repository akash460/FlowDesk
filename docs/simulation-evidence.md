# FlowDesk — Capacity Sanity Check & Simulation Evidence

> **Label:** Simulation results on fictional sample data; not production or clinical outcome evidence.

---

## 1. Capacity Sanity Check (PRD Section 9.3)

Generated deterministically before seeding via `npm run seed:capacity` (`scripts/capacity-check.ts`, seed `flowdesk-v1-seed-2026`, day `2026-12-20`, window `08:00–20:00 IST`).

**Capacity denominator rule:** Scheduled shift minutes across all resources in the category with planned 30-minute breaks **excluded** consistently from both full-day and morning-window denominators. Outage minutes are tracked separately and not excluded from baseline scheduled capacity.

### Summary

- Patients / Visits: `500` (`350` appointments / `150` walk-ins)
- Total service steps: `1,139`
- Resources: `12` doctors (6 full-day 08:00–20:00, 3 morning 08:00–16:00, 3 afternoon 12:00–20:00), `8` diagnostic stations (all 08:00–20:00)

| Resource Category | Tasks | Full-Day Demand (min) | Full-Day Capacity (min) | Full-Day D/C Ratio | Morning (08:00–11:30) Demand | Morning Capacity | Morning D/C Ratio | In 80–95% Target? |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| `STATION` | 722 | 5,004 | 5,520 | **0.907 (90.7%)** | 2,133 | 1,680 | **1.270 (127.0%)** | Yes |
| `DOCTOR` | 417 | 6,255 | 6,840 | **0.914 (91.4%)** | 2,715 | 1,890 | **1.437 (143.7%)** | Yes |

> Note: A demand-to-capacity ratio above 100% during the morning peak represents **offered demand**, not achieved utilisation. A single resource's actual utilisation can never exceed 100% of scheduled available time.

### Per-Test Demand (Configured Fictional Durations)

| Test Code | Count | Expected Duration (min) | Total Offered Demand (min) |
|---|---:|---:|---:|
| `CBC` | 197 | 5 | 985 |
| `GLU` | 167 | 4 | 668 |
| `LIPID` | 44 | 6 | 264 |
| `URINE` | 49 | 5 | 245 |
| `THYROID` | 44 | 5 | 220 |
| `LFT` | 44 | 5 | 220 |
| `ECG` | 57 | 12 | 684 |
| `USG` | 79 | 15 | 1,185 |
| `XRAY` | 41 | 13 | 533 |
| `CONSULT` | 417 | 15 | 6,255 |

---

## 2. FIFO vs FlowDesk Simulation Comparison

**Pre-registered hypothesis (recorded before running the simulator):**
On the same deterministic fictional event stream with morning peak contention, FlowDesk's Tier 1 prolonged-wait escalation (`>= 90 min`) and appointment bonus (`+20 min`) are expected to reduce **maximum wait** and **count of waits >= 90 minutes** compared to the operational FIFO baseline (which still respects hard eligibility, dependencies, patient exclusivity, compatibility, and staff urgency). Mean wait may be similar.

**Status:** *Pending Phase 2 pure simulator execution — results will be pasted verbatim after running the script.*
