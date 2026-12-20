import { PrismaClient } from "@prisma/client";
import { getEnv } from "@/lib/env";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

export function getDb(): PrismaClient {
  if (!globalForPrisma.prisma) {
    const env = getEnv();
    globalForPrisma.prisma = new PrismaClient({
      datasources: {
        db: {
          url: env.DATABASE_URL,
        },
      },
      log: env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
      transactionOptions: {
        maxWait: 10_000,
        timeout: 25_000,
      },
    });
  }
  return globalForPrisma.prisma;
}

export type DbClient = PrismaClient;
export type DbTransactionClient = Parameters<
  Parameters<PrismaClient["$transaction"]>[0]
>[0];
