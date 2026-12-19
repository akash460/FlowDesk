import {
  computeCapacityReport,
  generateDeterministicDataset,
} from "../prisma/seed-data";

const dataset = generateDeterministicDataset();
const report = computeCapacityReport(dataset);

process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
