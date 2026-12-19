# FlowDesk — System Architecture

> Diagrams below reflect the **actual implemented modular monolith** in this repository.

## 1. High-Level Architecture

```mermaid
flowchart LR
  UI["Staff & Manager Browser (Next.js App Router)"] --> MW["Middleware (Clerk or guarded DEV_AUTH_STUB)"]
  PAT["Patient Mobile (/s/[token])"] --> PUB["GET /api/public/status"]

  MW --> API["REST Route Handlers (src/app/api/**)"]
  API --> GUARD["Auth + RBAC + Zod .strict() + Origin"]
  GUARD --> SVC["Application Services (src/server/services/*)"]

  SVC --> ENG["Pure Engine (src/lib/engine/*)"]
  SVC --> CLK["Dual Clock (src/lib/clock/index.ts)"]
  SVC --> DB[("PostgreSQL via Prisma (src/lib/db)")]

  PUB --> RL["DB Rate Limiter (RateLimitBucket)"]
  RL --> DB
  PUB --> TOK["HMAC-SHA256 Token Hash (tokens.ts)"]
  TOK --> DB
```

## 2. Recommendation & Transactional Approval Sequence

```mermaid
sequenceDiagram
  actor Staff as Reception / Doctor / Manager
  participant UI as Live Queue (/queue)
  participant API as POST /api/queue/approve-call
  participant SVC as queueService.approveAndCallNext
  participant REC as reconcileInTransaction
  participant ENG as Pure Engine (pickNext)
  participant DB as PostgreSQL

  UI->>API: resourceId, visitStepId, expected versions
  API->>API: assertSameOrigin + requireRole + Zod .strict()
  API->>SVC: approveAndCallNext(input, actor)
  SVC->>DB: BEGIN TRANSACTION
  SVC->>REC: lazy reconcile(operationalNow)
  REC->>DB: expire overdue CALLED / recover resources / unlock deps
  SVC->>ENG: pickNext(resource, allTasks, operationalNow, policy)
  ENG-->>SVC: rankedCandidates + explanation + policyHash
  SVC->>DB: UPDATE VisitStep WHERE id=? AND version=?
  SVC->>DB: UPDATE Resource WHERE id=? AND version=?
  Note over SVC,DB: Partial unique index guards resource, step & patient exclusivity
  alt Stale version or conflict (0 rows / P2002)
    SVC-->>API: 409 CONFLICT
    API-->>UI: Refresh Live Queue
  else Success
    SVC->>DB: INSERT ResourceAssignment (RESERVED)
    SVC->>DB: INSERT EventLog (DecisionSnapshot top-5 + DB recordedAt)
    SVC-->>API: 200 OK + holdExpiresAt
  end
```

## 3. VisitStep State Machine

```mermaid
stateDiagram-v2
  [*] --> BLOCKED: Registered or prerequisite pending
  BLOCKED --> READY: Checked in & all dependencies COMPLETED
  READY --> CALLED: approveAndCallNext (reserves resource, 10m hold)
  CALLED --> IN_PROGRESS: startStep
  CALLED --> NO_SHOW: Hold expires via reconcile or markStepNoShow
  NO_SHOW --> READY: requeueNoShowStep (capped retained credit)
  IN_PROGRESS --> COMPLETED: completeStep (releases resource, unlocks dependents)
  BLOCKED --> CANCELLED: Appointment cancelled
  READY --> CANCELLED: Appointment cancelled
  COMPLETED --> [*]
  CANCELLED --> [*]
```

## 4. Architectural Layer Responsibilities

| Layer | Directory | Responsibility |
|---|---|---|
| Presentation | `src/app/`, `src/components/` | Pages, Live Queue, Chaos Panel, public status page, design system |
| Transport & Guard | `src/middleware.ts`, `src/app/api/`, `src/lib/auth/`, `src/lib/security/` | Clerk/dev-stub auth, DB role checks, Origin CSRF, strict Zod, safe errors, rate limit |
| Application Services | `src/server/services/` | Transactional workflows, lazy reconciliation, insights, scenario triggers |
| Pure Domain Engine | `src/lib/engine/` | Deterministic eligibility, tiered ranking, ETA E1–E11, routing, explanations, simulator |
| Clock & Config | `src/lib/clock/`, `src/lib/env.ts`, `src/lib/logger.ts` | Dual time domains, Zod fail-fast env, PII-redacted JSON logging |
| Persistence | `prisma/schema.prisma`, `prisma/migrations/`, `src/lib/db/` | PostgreSQL tables, partial unique indexes, immutability trigger |
