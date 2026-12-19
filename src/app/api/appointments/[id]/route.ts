import { NextResponse } from "next/server";
import { StepStatus, VisitStatus } from "@prisma/client";
import { requireRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import {
  ApiError,
  assertSameOrigin,
  createRequestId,
  jsonError,
  parseStrictJson,
} from "@/lib/security/http";
import { updateAppointmentSchema } from "@/lib/validation/schemas";
import { getOperationalContext } from "@/server/services/clockService";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const requestId = createRequestId();
  const startedAt = Date.now();
  try {
    assertSameOrigin(request);
    const staff = await requireRole(["RECEPTIONIST", "MANAGER"]);
    const { id } = await context.params;
    const body = await parseStrictJson(request, updateAppointmentSchema);
    const db = getDb();
    const clock = await getOperationalContext(db);

    const updated = await db.$transaction(async (tx) => {
      const visit = await tx.visit.findUnique({ where: { id } });
      if (!visit || visit.type !== "APPOINTMENT") {
        throw new ApiError(404, "APPOINTMENT_NOT_FOUND", "Appointment not found.");
      }

      if (body.action === "CANCEL") {
        const res = await tx.visit.update({
          where: { id },
          data: {
            status: VisitStatus.CANCELLED,
            cancelReason: body.reason ?? "Cancelled by staff",
          },
        });
        await tx.visitStep.updateMany({
          where: {
            visitId: id,
            status: { notIn: [StepStatus.COMPLETED, StepStatus.CANCELLED] },
          },
          data: {
            status: StepStatus.CANCELLED,
            skipOrCancelReason: body.reason ?? "Appointment cancelled",
            version: { increment: 1 },
          },
        });
        await tx.eventLog.create({
          data: {
            actorId: staff.id,
            actorRole: staff.role,
            entityType: "Visit",
            entityId: id,
            eventType: "APPOINTMENT_CANCELLED",
            reason: body.reason ?? "Cancelled by staff",
            occurredAt: clock.operationalNow,
            simulationRunId: clock.activeRunId,
          },
        });
        return res;
      }

      if (body.action === "REBOOK_NOW") {
        const res = await tx.visit.update({
          where: { id },
          data: {
            appointmentAt: clock.operationalNow,
            convertedToWalkInAt: null,
          },
        });
        await tx.eventLog.create({
          data: {
            actorId: staff.id,
            actorRole: staff.role,
            entityType: "Visit",
            entityId: id,
            eventType: "APPOINTMENT_REBOOKED",
            reason: body.reason ?? "Rebooked to current operational time",
            occurredAt: clock.operationalNow,
            simulationRunId: clock.activeRunId,
          },
        });
        return res;
      }

      if (!body.appointmentAt) {
        throw new ApiError(
          400,
          "MISSING_APPOINTMENT_TIME",
          "appointmentAt is required for RESCHEDULE.",
        );
      }
      const nextTime = new Date(body.appointmentAt);
      const res = await tx.visit.update({
        where: { id },
        data: { appointmentAt: nextTime, convertedToWalkInAt: null },
      });
      await tx.eventLog.create({
        data: {
          actorId: staff.id,
          actorRole: staff.role,
          entityType: "Visit",
          entityId: id,
          eventType: "APPOINTMENT_RESCHEDULED",
          reason: body.reason ?? "Rescheduled",
          metadata: { newAppointmentAt: nextTime.toISOString() },
          occurredAt: clock.operationalNow,
          simulationRunId: clock.activeRunId,
        },
      });
      return res;
    });

    return NextResponse.json({ visit: updated });
  } catch (err) {
    return jsonError(err, requestId, "/api/appointments/[id]", startedAt);
  }
}
