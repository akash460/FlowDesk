# FlowDesk — Operations Runbook

## 1. Environments & Required Variables

Configure separate databases (e.g., separate Neon branches) for `development`, `preview`, and `production`. Required variable names (see `.env.example` for safe placeholders):
- `DATABASE_URL` (pooled TLS URL with `sslmode=require` in production)
- `DIRECT_URL` (direct migration URL for Prisma)
- `APP_URL`, `NEXT_PUBLIC_APP_URL`
- `CLERK_SECRET_KEY`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `DEMO_MODE` (`false` in production; `true` only in isolated demo environments)
- `DEV_AUTH_STUB` (must be `false` outside local `development` — enforced by `src/lib/env.ts`)
- `PUBLIC_TOKEN_PEPPER` (random 32+ byte secret)
- `PUBLIC_TOKEN_TTL_HOURS`, `REVIEWER_ACCESS_TTL_DAYS`
- `RATE_LIMIT_WINDOW_SECONDS`, `RATE_LIMIT_MAX_PER_IP`, `RATE_LIMIT_MAX_PER_TOKEN`
- `OPERATIONAL_TIMEZONE` (`Asia/Kolkata`)
- `ALLOW_SEED`, `SEED_ENVIRONMENT_MARKER`

## 2. Database Migrations & Seed Safety
- **Never** run `prisma migrate dev` or `prisma db push` against production.
- Deploy migrations strictly via `npm run prisma:migrate:deploy`.
- `prisma/seed.ts` refuses to run when `NODE_ENV=production` or `SEED_ENVIRONMENT_MARKER=production` unless both `ALLOW_SEED=true` and `--confirm-production-seed` are supplied.

## 3. Backup, Restore & Migration Rollback
- On Neon PostgreSQL, enable point-in-time restore (PITR) and branch before running risky migrations.
- If a migration fails or causes a defect: pause traffic or roll back the app deployment, restore/branch from the pre-migration timestamp, and apply a forward-fix migration rather than editing applied migration history.

## 4. Secret Rotation & Token Revocation
- **Public status token pepper rotation:** Rotate `PUBLIC_TOKEN_PEPPER` in the host secret store; existing hashed tokens become invalid immediately and staff can regenerate links per visit.
- **Individual visit link revocation:** Reception/Manager clicks revoke on **Patients & Visits** (calls `DELETE /api/visits/[id]/status-token`), setting `revokedAt` to current wall-clock time so the old URL immediately returns `404`.
- **Reviewer access offboarding:** Set `StaffUser.active = false` or shorten `accessExpiresAt` (wall-clock) in PostgreSQL, and revoke the Clerk invitation/user inside the Clerk Dashboard after the review window ends.

## 5. Health & Logging
- Liveness: `GET /api/health` → `{ "status": "ok" }`
- Readiness: `GET /api/ready` → `{ "status": "ready" }` (503 if DB unreachable)
- Structured JSON logs via `src/lib/logger.ts` include `requestId`, `route`, `actorRole`, `statusCode`, `latencyMs`, and automatically redact PII/token/secret keys.
