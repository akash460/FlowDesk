import { describe, expect, it } from "vitest";
import { DEFAULT_SCHEDULING_POLICY, runQueueSimulation } from "@/lib/engine";
import { buildComparisonFixture } from "../../scripts/run-comparison";

describe("Pure In-Memory FIFO vs FlowDesk Simulator (PRD 10)", () => {
  it("27. produces byte-identical output for the same seed and policy twice", () => {
    const fixture = buildComparisonFixture();
    const run1 = runQueueSimulation(fixture, "FLOWDESK", DEFAULT_SCHEDULING_POLICY);
    const run2 = runQueueSimulation(fixture, "FLOWDESK", DEFAULT_SCHEDULING_POLICY);
    expect(JSON.stringify(run1)).toBe(JSON.stringify(run2));
  });

  it("runs both FIFO and FlowDesk over the identical 500-patient event stream with valid bounds", () => {
    const fixture = buildComparisonFixture();
    const fifo = runQueueSimulation(fixture, "FIFO", DEFAULT_SCHEDULING_POLICY);
    const flowdesk = runQueueSimulation(fixture, "FLOWDESK", DEFAULT_SCHEDULING_POLICY);

    expect(fifo.summary.totalTasks).toBe(flowdesk.summary.totalTasks);
    expect(fifo.summary.utilizationPercent).toBeLessThanOrEqual(100);
    expect(flowdesk.summary.utilizationPercent).toBeLessThanOrEqual(100);
    expect(fifo.summary.disclaimer).toContain("fictional sample data");
    expect(flowdesk.summary.disclaimer).toContain("fictional sample data");
  });
});
