# FlowDesk — API Reference

All responses return JSON. Errors follow `{ "error": { "code": string, "message": string, "requestId": string } }` with zero stack traces, SQL, or internal paths. All mutating routes validate `Origin`/`Host` against `APP_URL` and parse bodies with strict Zod `.strict()` schemas (64 KB limit). Pagination defaults to `25` with hard maximum `100`.

## Public Routes (No Staff Session Required)

| Method & Path | Auth | Notes |
|---|---|---|
| `GET /api/health` | Public | Returns `{ "status": "ok" }` |
| `GET /api/ready` | Public | Checks PostgreSQL (`SELECT 1`); returns `200` or `503` |
| `GET /api/public/status?token=...` | Public token | HMAC lookup, DB rate limit (wall-clock), `no-store`, `noindex`, `no-referrer`, strict non-PII allowlist, generic `404` for invalid/expired/revoked |

## Auth & Dev-Only Helpers

| Method & Path | Auth | Notes |
|---|---|---|
| `GET /api/auth/me` | Staff | Returns authenticated DB `StaffUser` summary and runtime flags |
| `GET /api/auth/dev-accounts` | Dev stub only | Returns `404` unless `NODE_ENV=development && DEV_AUTH_STUB=true` |
| `POST /api/auth/dev-login` | Dev stub only | Returns `404` outside dev; sets HttpOnly `SameSite=Lax` cookie storing `clerkUserId` |
| `POST /api/auth/dev-logout` | Public (same-origin) | Clears dev session cookie |

## Patients, Visits & Appointments

| Method & Path | Allowed Roles | Notes |
|---|---|---|
| `GET /api/patients` | `RECEPTIONIST`, `MANAGER` (or `demoReviewer`) | Paginated search by `publicCode` or fictional `displayName` |
| `POST /api/patients` | `RECEPTIONIST`, `MANAGER` | Registers fictional patient + `EventLog` |
| `GET /api/visits` | `RECEPTIONIST`, `MANAGER` (or `demoReviewer`) | Paginated day visits with steps & active token metadata |
| `POST /api/visits` | `RECEPTIONIST`, `MANAGER` | Multi-step creation with DAG cycle detection |
| `POST /api/visits/[id]/check-in` | `RECEPTIONIST`, `MANAGER` | Applies appointment grace/late walk-in conversion |
| `POST /api/visits/[id]/status-token` | `RECEPTIONIST`, `MANAGER` | Revokes old tokens, returns raw token ONCE |
| `DELETE /api/visits/[id]/status-token` | `RECEPTIONIST`, `MANAGER` | Revokes active public status link |
| `GET /api/appointments` | `RECEPTIONIST`, `MANAGER` (or `demoReviewer`) | Returns early/on-time/late adherence badges |
| `PATCH /api/appointments/[id]` | `RECEPTIONIST`, `MANAGER` | `RESCHEDULE`, `REBOOK_NOW`, or `CANCEL` |
| `GET /api/test-types` | Any active staff | Active catalogue of 10 service types |

## Queue, Staff Permissions & Resources

| Method & Path | Allowed Roles | Notes |
|---|---|---|
| `GET /api/queue` | Any active staff (doctor scoped to own resource) | Runs lazy `reconcile`; returns resources, recommendations, rows & ETA ranges |
| `GET /api/queue/recommend?resourceId=...` | Any active staff (doctor scoped) | Returns `DecisionResult` + expected versions |
| `POST /api/queue/approve-call` | `RECEPTIONIST`, `DOCTOR` (own), `MANAGER` | Transactional optimistic lock; override requires `MANAGER` + reason; stores `DecisionSnapshot` |
| `POST /api/queue/steps/[id]/start` | `RECEPTIONIST`, `DOCTOR` (own), `MANAGER` | `CALLED -> IN_PROGRESS` |
| `POST /api/queue/steps/[id]/complete` | `RECEPTIONIST`, `DOCTOR` (own), `MANAGER` | `IN_PROGRESS -> COMPLETED`, releases resource, unlocks dependents |
| `POST /api/queue/steps/[id]/no-show` | `RECEPTIONIST`, `MANAGER` | Rejects `409` before 10m operational hold expires |
| `POST /api/queue/steps/[id]/requeue` | `RECEPTIONIST`, `MANAGER` | Requeues `NO_SHOW` with capped retained credit |
| `POST /api/queue/steps/[id]/urgency` | `DOCTOR`/`MANAGER` **with `canAssignUrgency=true`** | Mandatory reason; computes displacement credits |
| `POST /api/queue/steps/[id]/early-fit` | `RECEPTIONIST`, `MANAGER` | Allowed only when resource otherwise idle with zero waiting eligible tasks |
| `POST /api/queue/steps/[id]/reassign` | `MANAGER` | Human-approved reroute between compatible resources |
| `GET /api/staff` | `MANAGER` | Lists staff & `canAssignUrgency` flags |
| `PATCH /api/staff/[id]/urgency-permission` | `MANAGER` | Cannot self-grant or grant to `RECEPTIONIST`; audited |
| `GET /api/resources` | Any active staff (doctor scoped) | Capabilities, impacted tasks, compatible alternatives |
| `PATCH /api/resources/[id]/status` | `MANAGER`, `DOCTOR` (own; no `DOWN`) | Blocks `DOWN`/`OFF_SHIFT` while `IN_PROGRESS` |

## Analytics, Audit & Demo Simulation

| Method & Path | Allowed Roles | Notes |
|---|---|---|
| `GET /api/overview` | Any active staff / `demoReviewer` | Live KPIs, queue-by-test, disruptions, recent events |
| `GET /api/insights` | `MANAGER` / `demoReviewer` | Avoidable idle minutes + root causes + suggestions |
| `GET /api/activity` | `MANAGER` / `demoReviewer` | Paginated append-only `EventLog` ordered by `recordedAt` |
| `GET /api/simulation/state` | `DEMO_MODE=true` + `MANAGER`/`demoReviewer` | Returns `404` when `DEMO_MODE=false` |
| `POST /api/simulation/clock/advance` | `DEMO_MODE=true` + `MANAGER`/`demoReviewer` | Advances DB clock (+5/+15/+30/45/60m) + triggers lazy reconcile |
| `POST /api/simulation/reset` | `DEMO_MODE=true` + `MANAGER`/`demoReviewer` | Deletes & reseeds ONLY `simulationRunId`-tagged demo rows |
| `POST /api/simulation/scenarios` | `DEMO_MODE=true` + `MANAGER`/`demoReviewer` | Executes named disruption; `URGENT_INSERT` still enforces `canAssignUrgency=true` |
| `GET/POST /api/simulation/comparison` | `DEMO_MODE=true` + `MANAGER`/`demoReviewer` | Runs/fetches FIFO vs FlowDesk `SimulationRun` outputs |
