import { AssignmentState, ResourceStatus, StepStatus } from "@prisma/client";
import { getDb, type DbClient, type DbTransactionClient } from "@/lib/db";
import { reconcileState } from "@/lib/engine";
import { loadEngineSnapshot } from "@/server/domain-mappers";
import { getOperationalContext, type OperationalClockContext } from "./clockService";

/**
 * Lazy, idempotent server-side reconciliation (PRD 6.10).
 * Runs inside a transaction on queue reads and mutations using operationalNow.
 * Running twice at the same operational time changes zero rows on the second pass.
 */
export async function reconcileInTransaction(
  tx: DbTransactionClient,
  context: OperationalClockContext,
): Promise<number> {
  const { policy, engineResources, engineTasks } = await loadEngineSnapshot(
    tx,
    context.dayKey,
    context.mode === "DEMO" ? context.activeRunId : undefined,
    { includeDurationStats: false },
  );

  const result = reconcileState(
    engineTasks,
    engineResources,
    context.operationalNow.getTime(),
    policy,
  );

  let applied = 0;

  for (const transition of result.transitions) {
    if (transition.kind === "NO_SHOW_EXPIRED") {
      const updatedStep = await tx.visitStep.updateMany({
        where: { id: transition.entityId, status: StepStatus.CALLED },
        data: {
          status: StepStatus.NO_SHOW,
          assignedResourceId: null,
          noShowHoldExpiresAt: context.operationalNow,
          version: { increment: 1 },
        },
      });
      if (updatedStep.count === 0) continue;

      await tx.resourceAssignment.updateMany({
        where: {
          visitStepId: transition.entityId,
          state: AssignmentState.RESERVED,
        },
        data: {
          state: AssignmentState.NO_SHOW_EXPIRED,
          releasedAt: context.operationalNow,
          version: { increment: 1 },
        },
      });

      if (transition.resourceId) {
        await tx.resource.updateMany({
          where: { id: transition.resourceId, status: ResourceStatus.BUSY },
          data: {
            status: ResourceStatus.AVAILABLE,
            version: { increment: 1 },
          },
        });
      }

      await tx.eventLog.create({
        data: {
          actorId: null,
          actorRole: "SYSTEM",
          entityType: "VisitStep",
          entityId: transition.entityId,
          eventType: "NO_SHOW_HOLD_EXPIRED",
          reason: transition.reason,
          metadata: {
            releasedResourceId: transition.resourceId ?? null,
            noShowHoldMinutes: policy.noShowHoldMinutes,
          },
          occurredAt: context.operationalNow,
          simulationRunId: context.activeRunId,
        },
      });
      applied += 1;
    } else if (transition.kind === "RESOURCE_RECOVERED" && transition.resourceId) {
      const resModel = result.updatedResources.find((r) => r.id === transition.resourceId);
      const nextStatus =
        resModel?.status === "BUSY" ? ResourceStatus.BUSY : ResourceStatus.AVAILABLE;

      const updated = await tx.resource.updateMany({
        where: {
          id: transition.resourceId,
          status: { in: [ResourceStatus.DELAYED, ResourceStatus.DOWN] },
          unavailableUntil: { lte: context.operationalNow },
        },
        data: {
          status: nextStatus,
          unavailableUntil: null,
          unavailableReason: null,
          version: { increment: 1 },
        },
      });
      if (updated.count === 0) continue;

      await tx.eventLog.create({
        data: {
          actorId: null,
          actorRole: "SYSTEM",
          entityType: "Resource",
          entityId: transition.resourceId,
          eventType: "RESOURCE_RECOVERED",
          reason: transition.reason,
          metadata: { nextStatus },
          occurredAt: context.operationalNow,
          simulationRunId: context.activeRunId,
        },
      });
      applied += 1;
    } else if (transition.kind === "TASK_BECAME_READY") {
      const stepBefore = await tx.visitStep.findUnique({
        where: { id: transition.entityId },
        include: { visit: { select: { checkedInAt: true } } },
      });
      if (!stepBefore || stepBefore.status !== StepStatus.BLOCKED) continue;

      await tx.visitStep.updateMany({
        where: { id: transition.entityId, status: StepStatus.BLOCKED },
        data: {
          status: StepStatus.READY,
          eligibleSince: stepBefore.eligibleSince ?? context.operationalNow,
          version: { increment: 1 },
        },
      });

      await tx.eventLog.create({
        data: {
          actorId: null,
          actorRole: "SYSTEM",
          entityType: "VisitStep",
          entityId: transition.entityId,
          eventType: "STEP_UNLOCKED_READY",
          reason: transition.reason,
          occurredAt: context.operationalNow,
          simulationRunId: context.activeRunId,
        },
      });
      applied += 1;
    }
  }

  return applied;
}

export async function runLazyReconcile(
  db: DbClient = getDb(),
): Promise<{ context: OperationalClockContext; transitionsApplied: number }> {
  const context = await getOperationalContext(db);
  // Pre-check outside a transaction to avoid holding PgBouncer/Neon connections open on read-only requests.
  const preCheck = await loadEngineSnapshot(
    db,
    context.dayKey,
    context.mode === "DEMO" ? context.activeRunId : undefined,
    { includeDurationStats: false },
  );
  const preview = reconcileState(
    preCheck.engineTasks,
    preCheck.engineResources,
    context.operationalNow.getTime(),
    preCheck.policy,
  );
  if (preview.transitions.length === 0) {
    return { context, transitionsApplied: 0 };
  }

  const transitionsApplied = await db.$transaction((tx) =>
    reconcileInTransaction(tx, context),
  );
  return { context, transitionsApplied };
}
