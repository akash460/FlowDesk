import { ClockMode } from "@prisma/client";
import {
  formatOperationalDateKey,
  makeIstInstant,
  resolveOperationalNow,
  wallClockNow,
} from "@/lib/clock";
import { getDb, type DbClient, type DbTransactionClient } from "@/lib/db";
import { isDemoModeEnabled } from "@/lib/env";

export interface OperationalClockContext {
  mode: "REAL" | "DEMO";
  dayKey: string;
  operationalNow: Date;
  activeRunId: string | null;
  snapshotName: string | null;
}

export async function getOperationalContext(
  db: DbClient | DbTransactionClient = getDb(),
): Promise<OperationalClockContext> {
  const row = await db.simulationState.findUnique({ where: { key: "default" } });
  const demoAllowed = isDemoModeEnabled();

  if (demoAllowed && row && row.mode === ClockMode.DEMO && row.simulatedAt) {
    return {
      mode: "DEMO",
      dayKey: row.dayKey,
      operationalNow: resolveOperationalNow({
        mode: "DEMO",
        simulatedAt: row.simulatedAt,
      }),
      activeRunId: row.activeRunId,
      snapshotName: row.snapshotName,
    };
  }

  const now = wallClockNow();
  return {
    mode: "REAL",
    dayKey: row?.dayKey ?? formatOperationalDateKey(now),
    operationalNow: now,
    activeRunId: null,
    snapshotName: null,
  };
}

export async function ensureSimulationStateInitialized(
  dayKey: string,
  runId: string,
): Promise<OperationalClockContext> {
  const db = getDb();
  const initialAt = makeIstInstant(dayKey, 8, 0);
  const row = await db.simulationState.upsert({
    where: { key: "default" },
    update: {
      mode: ClockMode.DEMO,
      dayKey,
      simulatedAt: initialAt,
      activeRunId: runId,
    },
    create: {
      key: "default",
      mode: ClockMode.DEMO,
      dayKey,
      simulatedAt: initialAt,
      activeRunId: runId,
      snapshotName: "day-start",
    },
  });
  return {
    mode: "DEMO",
    dayKey: row.dayKey,
    operationalNow: row.simulatedAt ?? initialAt,
    activeRunId: row.activeRunId,
    snapshotName: row.snapshotName,
  };
}
