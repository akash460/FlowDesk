import { describe, expect, it } from "vitest";
import {
  formatOperationalDateKey,
  formatOperationalTime,
  makeIstInstant,
  resolveOperationalNow,
  wallClockNow,
} from "@/lib/clock";

describe("src/lib/clock/index.ts", () => {
  it("keeps operational simulated time completely independent of wallClockNow()", () => {
    const simulated = makeIstInstant("2026-12-20", 8, 30);
    const opNow = resolveOperationalNow({ mode: "DEMO", simulatedAt: simulated });
    const wall = wallClockNow();

    expect(opNow.getTime()).toBe(simulated.getTime());
    expect(Math.abs(wall.getTime() - Date.now())).toBeLessThan(1000);
    expect(opNow.toISOString()).not.toBe(wall.toISOString());
  });

  it("uses real time when mode is REAL", () => {
    const opNow = resolveOperationalNow({
      mode: "REAL",
      simulatedAt: makeIstInstant("2020-01-01", 8, 0),
    });
    expect(Math.abs(opNow.getTime() - Date.now())).toBeLessThan(1000);
  });

  it("formats UTC instants in Asia/Kolkata accurately", () => {
    const eightAmIst = makeIstInstant("2026-12-20", 8, 0);
    expect(eightAmIst.toISOString()).toBe("2026-12-20T02:30:00.000Z");
    expect(formatOperationalDateKey(eightAmIst)).toBe("2026-12-20");
    expect(formatOperationalTime(eightAmIst).toLowerCase()).toContain("8:00");
  });
});
