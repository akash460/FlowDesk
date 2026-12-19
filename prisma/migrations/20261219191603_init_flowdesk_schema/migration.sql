-- CreateEnum
CREATE TYPE "StaffRole" AS ENUM ('RECEPTIONIST', 'DOCTOR', 'MANAGER');

-- CreateEnum
CREATE TYPE "VisitType" AS ENUM ('APPOINTMENT', 'WALK_IN');

-- CreateEnum
CREATE TYPE "VisitStatus" AS ENUM ('REGISTERED', 'CHECKED_IN', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "StepStatus" AS ENUM ('BLOCKED', 'WAITING', 'READY', 'CALLED', 'IN_PROGRESS', 'COMPLETED', 'NO_SHOW', 'CANCELLED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "ResourceCategory" AS ENUM ('STATION', 'DOCTOR');

-- CreateEnum
CREATE TYPE "ResourceStatus" AS ENUM ('AVAILABLE', 'BUSY', 'DELAYED', 'DOWN', 'OFF_SHIFT');

-- CreateEnum
CREATE TYPE "AssignmentState" AS ENUM ('RESERVED', 'ACTIVE', 'COMPLETED', 'RELEASED', 'NO_SHOW_EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ClockMode" AS ENUM ('REAL', 'DEMO');

-- CreateEnum
CREATE TYPE "SimulationPolicy" AS ENUM ('FIFO', 'FLOWDESK');

-- CreateTable
CREATE TABLE "StaffUser" (
    "id" TEXT NOT NULL,
    "clerkUserId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "StaffRole" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "canAssignUrgency" BOOLEAN NOT NULL DEFAULT false,
    "demoReviewer" BOOLEAN NOT NULL DEFAULT false,
    "accessExpiresAt" TIMESTAMP(3),
    "doctorResourceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffUser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TestType" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "resourceCategory" "ResourceCategory" NOT NULL,
    "expectedDurationMinutes" INTEGER NOT NULL,
    "description" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TestType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Resource" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "ResourceCategory" NOT NULL,
    "specialtyOrZone" TEXT NOT NULL,
    "roomLabel" TEXT NOT NULL,
    "shiftStartMinute" INTEGER NOT NULL,
    "shiftEndMinute" INTEGER NOT NULL,
    "breakStartMinute" INTEGER,
    "breakEndMinute" INTEGER,
    "status" "ResourceStatus" NOT NULL DEFAULT 'AVAILABLE',
    "unavailableUntil" TIMESTAMP(3),
    "unavailableReason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "simulationRunId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Resource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResourceCapability" (
    "id" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "testTypeId" TEXT NOT NULL,

    CONSTRAINT "ResourceCapability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Patient" (
    "id" TEXT NOT NULL,
    "publicCode" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "phone" TEXT,
    "simulationRunId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Patient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Visit" (
    "id" TEXT NOT NULL,
    "publicRef" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "visitDay" TEXT NOT NULL,
    "type" "VisitType" NOT NULL,
    "appointmentAt" TIMESTAMP(3),
    "arrivedAt" TIMESTAMP(3),
    "checkedInAt" TIMESTAMP(3),
    "convertedToWalkInAt" TIMESTAMP(3),
    "status" "VisitStatus" NOT NULL DEFAULT 'REGISTERED',
    "cancelReason" TEXT,
    "simulationRunId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Visit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PublicStatusToken" (
    "id" TEXT NOT NULL,
    "visitId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PublicStatusToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VisitStep" (
    "id" TEXT NOT NULL,
    "visitId" TEXT NOT NULL,
    "testTypeId" TEXT NOT NULL,
    "status" "StepStatus" NOT NULL DEFAULT 'BLOCKED',
    "urgent" BOOLEAN NOT NULL DEFAULT false,
    "urgentById" TEXT,
    "urgentReason" TEXT,
    "urgentAt" TIMESTAMP(3),
    "eligibleSince" TIMESTAMP(3),
    "calledAt" TIMESTAMP(3),
    "noShowHoldExpiresAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "actualDurationMinutes" INTEGER,
    "assignedResourceId" TEXT,
    "requeueCount" INTEGER NOT NULL DEFAULT 0,
    "lastRequeuedAt" TIMESTAMP(3),
    "retainedCreditMinutes" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "displacementCount" INTEGER NOT NULL DEFAULT 0,
    "displacementCreditMinutes" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "earlyFitApproved" BOOLEAN NOT NULL DEFAULT false,
    "skipOrCancelReason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "simulationRunId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VisitStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StepDependency" (
    "id" TEXT NOT NULL,
    "visitStepId" TEXT NOT NULL,
    "dependsOnStepId" TEXT NOT NULL,

    CONSTRAINT "StepDependency_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResourceAssignment" (
    "id" TEXT NOT NULL,
    "visitStepId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "state" "AssignmentState" NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL,
    "startedAt" TIMESTAMP(3),
    "releasedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "overrideReason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "simulationRunId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResourceAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EventLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "actorRole" TEXT,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "reason" TEXT,
    "metadata" JSONB,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "simulationRunId" TEXT,

    CONSTRAINT "EventLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PolicyConfig" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "values" JSONB NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PolicyConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SimulationState" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "mode" "ClockMode" NOT NULL DEFAULT 'REAL',
    "dayKey" TEXT NOT NULL,
    "simulatedAt" TIMESTAMP(3),
    "activeRunId" TEXT,
    "snapshotName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SimulationState_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SimulationRun" (
    "id" TEXT NOT NULL,
    "scenarioName" TEXT NOT NULL,
    "seed" TEXT NOT NULL,
    "policy" "SimulationPolicy" NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "simulatedStart" TIMESTAMP(3) NOT NULL,
    "simulatedEnd" TIMESTAMP(3) NOT NULL,
    "summary" JSONB NOT NULL,
    "config" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SimulationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateLimitBucket" (
    "id" TEXT NOT NULL,
    "bucketKey" TEXT NOT NULL,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StaffUser_clerkUserId_key" ON "StaffUser"("clerkUserId");

-- CreateIndex
CREATE UNIQUE INDEX "StaffUser_email_key" ON "StaffUser"("email");

-- CreateIndex
CREATE UNIQUE INDEX "StaffUser_doctorResourceId_key" ON "StaffUser"("doctorResourceId");

-- CreateIndex
CREATE INDEX "StaffUser_role_active_idx" ON "StaffUser"("role", "active");

-- CreateIndex
CREATE UNIQUE INDEX "TestType_code_key" ON "TestType"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Resource_code_key" ON "Resource"("code");

-- CreateIndex
CREATE INDEX "Resource_category_status_idx" ON "Resource"("category", "status");

-- CreateIndex
CREATE INDEX "Resource_simulationRunId_idx" ON "Resource"("simulationRunId");

-- CreateIndex
CREATE INDEX "ResourceCapability_testTypeId_idx" ON "ResourceCapability"("testTypeId");

-- CreateIndex
CREATE UNIQUE INDEX "ResourceCapability_resourceId_testTypeId_key" ON "ResourceCapability"("resourceId", "testTypeId");

-- CreateIndex
CREATE UNIQUE INDEX "Patient_publicCode_key" ON "Patient"("publicCode");

-- CreateIndex
CREATE INDEX "Patient_simulationRunId_idx" ON "Patient"("simulationRunId");

-- CreateIndex
CREATE INDEX "Patient_displayName_idx" ON "Patient"("displayName");

-- CreateIndex
CREATE UNIQUE INDEX "Visit_publicRef_key" ON "Visit"("publicRef");

-- CreateIndex
CREATE INDEX "Visit_visitDay_status_idx" ON "Visit"("visitDay", "status");

-- CreateIndex
CREATE INDEX "Visit_patientId_idx" ON "Visit"("patientId");

-- CreateIndex
CREATE INDEX "Visit_type_appointmentAt_idx" ON "Visit"("type", "appointmentAt");

-- CreateIndex
CREATE INDEX "Visit_simulationRunId_idx" ON "Visit"("simulationRunId");

-- CreateIndex
CREATE UNIQUE INDEX "PublicStatusToken_tokenHash_key" ON "PublicStatusToken"("tokenHash");

-- CreateIndex
CREATE INDEX "PublicStatusToken_visitId_revokedAt_idx" ON "PublicStatusToken"("visitId", "revokedAt");

-- CreateIndex
CREATE INDEX "PublicStatusToken_expiresAt_idx" ON "PublicStatusToken"("expiresAt");

-- CreateIndex
CREATE INDEX "VisitStep_status_eligibleSince_idx" ON "VisitStep"("status", "eligibleSince");

-- CreateIndex
CREATE INDEX "VisitStep_visitId_idx" ON "VisitStep"("visitId");

-- CreateIndex
CREATE INDEX "VisitStep_testTypeId_status_completedAt_idx" ON "VisitStep"("testTypeId", "status", "completedAt");

-- CreateIndex
CREATE INDEX "VisitStep_assignedResourceId_status_idx" ON "VisitStep"("assignedResourceId", "status");

-- CreateIndex
CREATE INDEX "VisitStep_simulationRunId_idx" ON "VisitStep"("simulationRunId");

-- CreateIndex
CREATE INDEX "StepDependency_dependsOnStepId_idx" ON "StepDependency"("dependsOnStepId");

-- CreateIndex
CREATE UNIQUE INDEX "StepDependency_visitStepId_dependsOnStepId_key" ON "StepDependency"("visitStepId", "dependsOnStepId");

-- CreateIndex
CREATE INDEX "ResourceAssignment_resourceId_state_idx" ON "ResourceAssignment"("resourceId", "state");

-- CreateIndex
CREATE INDEX "ResourceAssignment_visitStepId_state_idx" ON "ResourceAssignment"("visitStepId", "state");

-- CreateIndex
CREATE INDEX "ResourceAssignment_patientId_state_idx" ON "ResourceAssignment"("patientId", "state");

-- CreateIndex
CREATE INDEX "ResourceAssignment_simulationRunId_idx" ON "ResourceAssignment"("simulationRunId");

-- CreateIndex
CREATE INDEX "EventLog_recordedAt_id_idx" ON "EventLog"("recordedAt", "id");

-- CreateIndex
CREATE INDEX "EventLog_entityType_entityId_idx" ON "EventLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "EventLog_simulationRunId_idx" ON "EventLog"("simulationRunId");

-- CreateIndex
CREATE INDEX "EventLog_eventType_occurredAt_idx" ON "EventLog"("eventType", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "PolicyConfig_key_key" ON "PolicyConfig"("key");

-- CreateIndex
CREATE UNIQUE INDEX "SimulationState_key_key" ON "SimulationState"("key");

-- CreateIndex
CREATE INDEX "SimulationRun_scenarioName_createdAt_idx" ON "SimulationRun"("scenarioName", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RateLimitBucket_bucketKey_key" ON "RateLimitBucket"("bucketKey");

-- CreateIndex
CREATE INDEX "RateLimitBucket_windowStart_idx" ON "RateLimitBucket"("windowStart");

-- AddForeignKey
ALTER TABLE "StaffUser" ADD CONSTRAINT "StaffUser_doctorResourceId_fkey" FOREIGN KEY ("doctorResourceId") REFERENCES "Resource"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceCapability" ADD CONSTRAINT "ResourceCapability_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "Resource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceCapability" ADD CONSTRAINT "ResourceCapability_testTypeId_fkey" FOREIGN KEY ("testTypeId") REFERENCES "TestType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Visit" ADD CONSTRAINT "Visit_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PublicStatusToken" ADD CONSTRAINT "PublicStatusToken_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "Visit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisitStep" ADD CONSTRAINT "VisitStep_visitId_fkey" FOREIGN KEY ("visitId") REFERENCES "Visit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisitStep" ADD CONSTRAINT "VisitStep_testTypeId_fkey" FOREIGN KEY ("testTypeId") REFERENCES "TestType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisitStep" ADD CONSTRAINT "VisitStep_urgentById_fkey" FOREIGN KEY ("urgentById") REFERENCES "StaffUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VisitStep" ADD CONSTRAINT "VisitStep_assignedResourceId_fkey" FOREIGN KEY ("assignedResourceId") REFERENCES "Resource"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StepDependency" ADD CONSTRAINT "StepDependency_visitStepId_fkey" FOREIGN KEY ("visitStepId") REFERENCES "VisitStep"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StepDependency" ADD CONSTRAINT "StepDependency_dependsOnStepId_fkey" FOREIGN KEY ("dependsOnStepId") REFERENCES "VisitStep"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceAssignment" ADD CONSTRAINT "ResourceAssignment_visitStepId_fkey" FOREIGN KEY ("visitStepId") REFERENCES "VisitStep"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceAssignment" ADD CONSTRAINT "ResourceAssignment_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "Resource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceAssignment" ADD CONSTRAINT "ResourceAssignment_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResourceAssignment" ADD CONSTRAINT "ResourceAssignment_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "StaffUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EventLog" ADD CONSTRAINT "EventLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "StaffUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PolicyConfig" ADD CONSTRAINT "PolicyConfig_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "StaffUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Defense-in-depth database integrity constraints (PRD Section 11.2)
ALTER TABLE "StepDependency"
  ADD CONSTRAINT "step_dependency_no_self_loop"
  CHECK ("visitStepId" <> "dependsOnStepId");

-- Enforce one active/reserved assignment per resource, per step, and per patient (patient exclusivity).
CREATE UNIQUE INDEX "uq_active_assignment_resource"
  ON "ResourceAssignment" ("resourceId")
  WHERE "state" IN ('RESERVED', 'ACTIVE');

CREATE UNIQUE INDEX "uq_active_assignment_step"
  ON "ResourceAssignment" ("visitStepId")
  WHERE "state" IN ('RESERVED', 'ACTIVE');

CREATE UNIQUE INDEX "uq_active_assignment_patient"
  ON "ResourceAssignment" ("patientId")
  WHERE "state" IN ('RESERVED', 'ACTIVE');

-- Append-only guard for EventLog: forbid UPDATE always; allow DELETE only for demo-tagged isolated resets.
CREATE OR REPLACE FUNCTION prevent_event_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'EventLog is append-only and cannot be updated';
  END IF;
  IF TG_OP = 'DELETE' AND OLD."simulationRunId" IS NULL THEN
    RAISE EXCEPTION 'Non-demo EventLog rows are immutable and cannot be deleted';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_event_log_immutable
  BEFORE UPDATE OR DELETE ON "EventLog"
  FOR EACH ROW
  EXECUTE FUNCTION prevent_event_log_mutation();
