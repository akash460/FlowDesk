import { z } from "zod";

export const createPatientSchema = z
  .object({
    displayName: z.string().trim().min(2).max(100),
    phone: z.string().trim().min(5).max(20).optional(),
  })
  .strict();

export const createVisitStepInputSchema = z
  .object({
    localKey: z.string().trim().min(1).max(32),
    testTypeCode: z.string().trim().min(1).max(32),
    dependsOnKeys: z.array(z.string().trim().min(1).max(32)).max(10).default([]),
  })
  .strict();

export const createVisitSchema = z
  .object({
    patientId: z.string().trim().min(1).max(64),
    type: z.enum(["APPOINTMENT", "WALK_IN"]),
    appointmentAt: z.string().datetime().optional(),
    checkInNow: z.boolean().default(false),
    steps: z.array(createVisitStepInputSchema).min(1).max(10),
  })
  .strict();

export const checkInVisitSchema = z
  .object({
    visitId: z.string().trim().min(1).max(64),
    rebookToWalkIn: z.boolean().optional(),
  })
  .strict();

export const updateAppointmentSchema = z
  .object({
    appointmentAt: z.string().datetime().optional(),
    action: z.enum(["RESCHEDULE", "CANCEL", "REBOOK_NOW"]).default("RESCHEDULE"),
    reason: z.string().trim().min(2).max(250).optional(),
  })
  .strict();

export const addVisitStepsSchema = z
  .object({
    steps: z.array(createVisitStepInputSchema).min(1).max(10),
  })
  .strict();

export const approveCallSchema = z
  .object({
    resourceId: z.string().trim().min(1).max(64),
    visitStepId: z.string().trim().min(1).max(64),
    expectedStepVersion: z.number().int().min(1),
    expectedResourceVersion: z.number().int().min(1),
    overrideReason: z.string().trim().min(3).max(300).optional(),
  })
  .strict();

export const stepVersionSchema = z
  .object({
    expectedVersion: z.number().int().min(1),
    reason: z.string().trim().min(2).max(300).optional(),
  })
  .strict();

export const setUrgencySchema = z
  .object({
    urgent: z.boolean(),
    reason: z.string().trim().min(5).max(300),
    expectedVersion: z.number().int().min(1).optional(),
  })
  .strict();

export const earlyFitSchema = z
  .object({
    resourceId: z.string().trim().min(1).max(64),
    expectedStepVersion: z.number().int().min(1),
    expectedResourceVersion: z.number().int().min(1),
    reason: z.string().trim().min(3).max(300),
  })
  .strict();

export const updateResourceStatusSchema = z
  .object({
    status: z.enum(["AVAILABLE", "DELAYED", "DOWN", "OFF_SHIFT"]),
    durationMinutes: z.number().int().min(5).max(480).nullable().optional(),
    reason: z.string().trim().min(3).max(300).optional(),
    expectedVersion: z.number().int().min(1).optional(),
  })
  .strict();

export const reassignStepSchema = z
  .object({
    targetResourceId: z.string().trim().min(1).max(64),
    expectedStepVersion: z.number().int().min(1),
    expectedTargetResourceVersion: z.number().int().min(1),
    reason: z.string().trim().min(3).max(300),
  })
  .strict();

export const updateUrgencyPermissionSchema = z
  .object({
    canAssignUrgency: z.boolean(),
    reason: z.string().trim().min(5).max(300),
  })
  .strict();

export const advanceClockSchema = z
  .object({
    minutes: z.number().int().refine((n) => [5, 15, 30, 45, 60].includes(n), {
      message: "minutes must be one of 5, 15, 30, 45, 60",
    }),
  })
  .strict();

export const triggerScenarioSchema = z
  .object({
    scenario: z.enum([
      "BURST_15",
      "URGENT_INSERT",
      "DOCTOR_DELAY_45",
      "STATION_OUTAGE_60",
      "OVERRUN_15_TO_40",
      "NO_SHOW_AND_RETURN",
      "EARLY_ARRIVAL",
      "LATE_ARRIVAL",
      "PROLONGED_WAIT_90",
      "MULTI_TEST_DEMO",
    ]),
    targetId: z.string().trim().min(1).max(64).optional(),
    reason: z.string().trim().min(3).max(300).optional(),
  })
  .strict();

export const resetDemoSchema = z
  .object({
    snapshot: z.enum(["day-start", "midday"]).default("day-start"),
  })
  .strict();

export const devAuthLoginSchema = z
  .object({
    clerkUserId: z.string().trim().min(1).max(128),
  })
  .strict();

export const demoSwitchSchema = z
  .object({
    clerkUserId: z.string().trim().min(1).max(128).nullable(),
  })
  .strict();
