import { AssignmentState, ResourceStatus, StepStatus } from "@prisma/client";
import type { AuthenticatedStaff } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ApiError } from "@/lib/security/http";
import { loadEngineSnapshot } from "@/server/domain-mappers";
import { runLazyReconcile } from "./reconcileService";

export async function listResourcesWithImpact(staff: AuthenticatedStaff) {
  const db = getDb();
  const { context } = await runLazyReconcile(db);
  const demoRunFilter = context.mode === "DEMO" ? context.activeRunId : undefined;

  const resources = await db.resource.findMany({
    include: {
      capabilities: { include: { testType: true } },
    },
    orderBy: [{ category: "asc" }, { code: "asc" }],
  });

  const snapshot = await loadEngineSnapshot(db, context.dayKey, demoRunFilter);

  const visible =
    staff.role === "DOCTOR" && staff.doctorResourceId
      ? resources.filter((r) => r.id === staff.doctorResourceId)
      : resources;

  return visible.map((res) => {
    const capTestIds = new Set(res.capabilities.map((c) => c.testTypeId));
    const impactedSteps = snapshot.rawSteps.filter(
      (step) =>
        (step.status === StepStatus.READY ||
          step.status === StepStatus.WAITING ||
          step.status === StepStatus.CALLED) &&
        (step.assignedResourceId === res.id ||
          (step.assignedResourceId === null && capTestIds.has(step.testTypeId))),
    );

    const alternatives = resources
      .filter(
        (other) =>
          other.id !== res.id &&
          other.category === res.category &&
          other.status === ResourceStatus.AVAILABLE &&
          other.capabilities.some((c) => capTestIds.has(c.testTypeId)),
      )
      .map((other) => ({
        id: other.id,
        code: other.code,
        name: other.name,
        roomLabel: other.roomLabel,
        version: other.version,
        sharedTestTypeCodes: other.capabilities
          .filter((c) => capTestIds.has(c.testTypeId))
          .map((c) => c.testType.code),
      }));

    const activeStep = snapshot.rawSteps.find(
      (s) => s.assignedResourceId === res.id && s.status === StepStatus.IN_PROGRESS,
    );
    const calledStep = snapshot.rawSteps.find(
      (s) => s.assignedResourceId === res.id && s.status === StepStatus.CALLED,
    );

    return {
      id: res.id,
      code: res.code,
      name: res.name,
      category: res.category,
      specialtyOrZone: res.specialtyOrZone,
      roomLabel: res.roomLabel,
      shiftStartMinute: res.shiftStartMinute,
      shiftEndMinute: res.shiftEndMinute,
      breakStartMinute: res.breakStartMinute,
      breakEndMinute: res.breakEndMinute,
      status: res.status,
      unavailableUntil: res.unavailableUntil?.toISOString() ?? null,
      unavailableReason: res.unavailableReason,
      version: res.version,
      capabilities: res.capabilities.map((c) => ({
        id: c.testType.id,
        code: c.testType.code,
        name: c.testType.name,
      })),
      activeTask: activeStep
        ? {
            id: activeStep.id,
            patientPublicCode: activeStep.visit.patient.publicCode,
            testTypeCode: activeStep.testType.code,
            startedAt: activeStep.startedAt?.toISOString() ?? null,
            version: activeStep.version,
          }
        : null,
      calledTask: calledStep
        ? {
            id: calledStep.id,
            patientPublicCode: calledStep.visit.patient.publicCode,
            testTypeCode: calledStep.testType.code,
            holdExpiresAt: calledStep.noShowHoldExpiresAt?.toISOString() ?? null,
            version: calledStep.version,
          }
        : null,
      impactedTaskCount: impactedSteps.length,
      impactedTasks: impactedSteps.slice(0, 12).map((s) => ({
        stepId: s.id,
        patientPublicCode: s.visit.patient.publicCode,
        visitPublicRef: s.visit.publicRef,
        testTypeCode: s.testType.code,
        status: s.status,
        stepVersion: s.version,
        assignedResourceId: s.assignedResourceId,
      })),
      compatibleAlternatives: alternatives,
    };
  });
}

export async function updateResourceAvailability(
  resourceId: string,
  input: {
    status: "AVAILABLE" | "DELAYED" | "DOWN" | "OFF_SHIFT";
    durationMinutes?: number | null;
    reason?: string;
    expectedVersion?: number;
  },
  actor: AuthenticatedStaff,
) {
  const db = getDb();
  const { context } = await runLazyReconcile(db);

  return db.$transaction(async (tx) => {
    const existing = await tx.resource.findUnique({ where: { id: resourceId } });
    if (!existing) {
      throw new ApiError(404, "RESOURCE_NOT_FOUND", "Resource not found.");
    }

    // Never silently release a resource while service is IN_PROGRESS.
    const activeCount = await tx.visitStep.count({
      where: {
        assignedResourceId: resourceId,
        status: StepStatus.IN_PROGRESS,
      },
    });
    if (
      activeCount > 0 &&
      (input.status === "DOWN" || input.status === "OFF_SHIFT")
    ) {
      throw new ApiError(
        409,
        "RESOURCE_HAS_ACTIVE_SERVICE",
        "Complete or interrupt the active in-progress task before taking this resource offline.",
      );
    }

    const unavailableUntil =
      (input.status === "DELAYED" || input.status === "DOWN") &&
      input.durationMinutes != null
        ? new Date(
            context.operationalNow.getTime() + input.durationMinutes * 60_000,
          )
        : null;

    const statusEnum: ResourceStatus = input.status;
    const where =
      input.expectedVersion !== undefined
        ? { id: resourceId, version: input.expectedVersion }
        : { id: resourceId };

    const updated = await tx.resource.updateMany({
      where,
      data: {
        status: statusEnum,
        unavailableUntil,
        unavailableReason:
          input.status === "AVAILABLE" ? null : input.reason ?? `Marked ${input.status}`,
        version: { increment: 1 },
      },
    });
    if (updated.count === 0) {
      throw new ApiError(409, "CONFLICT_STALE_RESOURCE", "Resource changed concurrently.");
    }

    await tx.eventLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        entityType: "Resource",
        entityId: resourceId,
        eventType:
          input.status === "DOWN"
            ? "RESOURCE_OUTAGE_RECORDED"
            : input.status === "DELAYED"
              ? "DOCTOR_DELAY_RECORDED"
              : "RESOURCE_STATUS_UPDATED",
        reason: input.reason ?? `Status updated to ${input.status}`,
        metadata: {
          code: existing.code,
          oldStatus: existing.status,
          newStatus: input.status,
          from: context.operationalNow.toISOString(),
          until: unavailableUntil?.toISOString() ?? null,
          durationMinutes: input.durationMinutes ?? null,
        },
        occurredAt: context.operationalNow,
        simulationRunId: context.activeRunId,
      },
    });

    return tx.resource.findUnique({ where: { id: resourceId } });
  });
}

/**
 * Human-approved reassignment of a CALLED/READY task to another compatible available resource.
 * Never silently moves a patient.
 */
export async function approveReassignment(
  stepId: string,
  input: {
    targetResourceId: string;
    expectedStepVersion: number;
    expectedTargetResourceVersion: number;
    reason: string;
  },
  actor: AuthenticatedStaff,
) {
  const db = getDb();
  const { context } = await runLazyReconcile(db);

  return db.$transaction(async (tx) => {
    const step = await tx.visitStep.findUnique({
      where: { id: stepId },
      include: { visit: true, testType: true },
    });
    if (!step) throw new ApiError(404, "STEP_NOT_FOUND", "Step not found.");
    if (step.status === StepStatus.IN_PROGRESS) {
      throw new ApiError(
        409,
        "INVALID_TRANSITION",
        "Cannot reassign a step currently IN_PROGRESS.",
      );
    }

    const target = await tx.resource.findUnique({
      where: { id: input.targetResourceId },
      include: { capabilities: true },
    });
    if (!target) {
      throw new ApiError(404, "RESOURCE_NOT_FOUND", "Target resource not found.");
    }

    const compatible =
      target.category === step.testType.resourceCategory &&
      target.capabilities.some((c) => c.testTypeId === step.testTypeId);
    if (!compatible) {
      throw new ApiError(
        409,
        "RESOURCE_INCOMPATIBLE",
        "Target resource does not support this service type.",
      );
    }
    if (target.status !== ResourceStatus.AVAILABLE) {
      throw new ApiError(
        409,
        "RESOURCE_UNAVAILABLE",
        `Target resource is currently ${target.status}.`,
      );
    }

    const prevResId = step.assignedResourceId;

    // Release old reserved assignment if the step was CALLED
    if (step.status === StepStatus.CALLED) {
      await tx.resourceAssignment.updateMany({
        where: { visitStepId: stepId, state: AssignmentState.RESERVED },
        data: {
          state: AssignmentState.RELEASED,
          releasedAt: context.operationalNow,
          overrideReason: input.reason,
          version: { increment: 1 },
        },
      });
      if (prevResId) {
        await tx.resource.updateMany({
          where: { id: prevResId, status: ResourceStatus.BUSY },
          data: { status: ResourceStatus.AVAILABLE, version: { increment: 1 } },
        });
      }
    }

    const updatedStep = await tx.visitStep.updateMany({
      where: { id: stepId, version: input.expectedStepVersion },
      data: {
        assignedResourceId: target.id,
        status: StepStatus.CALLED,
        calledAt: context.operationalNow,
        version: { increment: 1 },
      },
    });
    if (updatedStep.count === 0) {
      throw new ApiError(409, "CONFLICT_STALE_STEP", "Step changed concurrently.");
    }

    const updatedTarget = await tx.resource.updateMany({
      where: {
        id: target.id,
        version: input.expectedTargetResourceVersion,
        status: ResourceStatus.AVAILABLE,
      },
      data: { status: ResourceStatus.BUSY, version: { increment: 1 } },
    });
    if (updatedTarget.count === 0) {
      throw new ApiError(
        409,
        "CONFLICT_STALE_RESOURCE",
        "Target resource changed concurrently.",
      );
    }

    await tx.resourceAssignment.create({
      data: {
        visitStepId: stepId,
        resourceId: target.id,
        patientId: step.visit.patientId,
        state: AssignmentState.RESERVED,
        assignedAt: context.operationalNow,
        approvedById: actor.id,
        overrideReason: input.reason,
        simulationRunId: context.mode === "DEMO" ? context.activeRunId : null,
      },
    });

    await tx.eventLog.create({
      data: {
        actorId: actor.id,
        actorRole: actor.role,
        entityType: "VisitStep",
        entityId: stepId,
        eventType: "REASSIGNMENT_APPROVED",
        reason: input.reason,
        metadata: {
          previousResourceId: prevResId,
          newResourceId: target.id,
          targetResourceCode: target.code,
        },
        occurredAt: context.operationalNow,
        simulationRunId: context.activeRunId,
      },
    });

    return tx.visitStep.findUnique({ where: { id: stepId } });
  });
}
