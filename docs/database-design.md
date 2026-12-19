# FlowDesk — Database Design

**Database:** PostgreSQL 16 (dev/test) · Neon PostgreSQL compatible (TLS `sslmode=require`)
**ORM:** Prisma 6 (`prisma/schema.prisma`)
**Timestamps:** Stored as UTC instants; displayed in `Asia/Kolkata`. Operational timestamps (`occurredAt`, `eligibleSince`, `calledAt`, `startedAt`, `completedAt`, `unavailableUntil`) follow operational/simulated time. Wall-clock timestamps (`recordedAt`, `createdAt`, `updatedAt`, `expiresAt`, `revokedAt`, `accessExpiresAt`, `windowStart`) always use real server/database time.

## Entity-Relationship Diagram

```mermaid
erDiagram
  StaffUser ||--o{ EventLog : writes
  StaffUser ||--o{ VisitStep : marks_urgent
  StaffUser ||--o{ ResourceAssignment : approves
  StaffUser ||--o{ PolicyConfig : updates
  Resource ||--o| StaffUser : doctor_account

  Patient ||--o{ Visit : has
  Patient ||--o{ ResourceAssignment : patient_exclusivity
  Visit ||--o{ VisitStep : contains
  Visit ||--o{ PublicStatusToken : exposes

  TestType ||--o{ VisitStep : typed_as
  TestType ||--o{ ResourceCapability : requires
  Resource ||--o{ ResourceCapability : supports
  Resource ||--o{ VisitStep : assigned_to
  Resource ||--o{ ResourceAssignment : allocates

  VisitStep ||--o{ ResourceAssignment : tracks
  VisitStep ||--o{ StepDependency : dependent
  VisitStep ||--o{ StepDependency : predecessor
```

## Defense-in-Depth Constraints (SQL Migration)

Located in `prisma/migrations/20261219191603_init_flowdesk_schema/migration.sql`:

1. **No Self-Dependencies:**
   ```sql
   ALTER TABLE "StepDependency"
     ADD CONSTRAINT "step_dependency_no_self_loop"
     CHECK ("visitStepId" <> "dependsOnStepId");
   ```
   *(Multi-hop cycles are rejected by DFS in `assertAcyclicDependencies` before DB writes.)*

2. **Three Partial Unique Indexes on `ResourceAssignment`** (enforce exclusivity atomically even under concurrent transactions):
   - `uq_active_assignment_resource` — one `RESERVED`/`ACTIVE` assignment per `resourceId`.
   - `uq_active_assignment_step` — one `RESERVED`/`ACTIVE` assignment per `visitStepId`.
   - `uq_active_assignment_patient` — one `RESERVED`/`ACTIVE` assignment per `patientId` (patient exclusivity!).

3. **Append-Only `EventLog` Trigger (`trg_event_log_immutable`):**
   - Rejects **every** `UPDATE` on `EventLog`.
   - Rejects `DELETE` whenever `OLD."simulationRunId" IS NULL` (permits isolated demo resets strictly on demo-tagged rows).

4. **Optimistic Concurrency:** `VisitStep.version`, `Resource.version`, and `ResourceAssignment.version` increment atomically inside conditional `updateMany({ where: { id, version } })` checks.

5. **Token Security:** `PublicStatusToken.tokenHash` stores only `HMAC-SHA256(token, PUBLIC_TOKEN_PEPPER)` with a unique index. Raw tokens are never persisted.
