import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/app/generated/prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma = globalForPrisma.prisma ?? new PrismaClient({
  adapter: new PrismaPg({
    // Interactive transactions require a direct/session-mode connection.
    // Supabase's port 6543 transaction pooler cannot reliably provide one.
    connectionString: process.env.TRANSACTION_DATABASE_URL || process.env.DIRECT_URL || process.env.DATABASE_URL!,
    max: 5,
  }),
  transactionOptions: { maxWait: 10_000, timeout: 20_000 },
});

// Next.js can evaluate this module in multiple server chunks. Cache in every
// environment so those chunks share one bounded PostgreSQL pool.
globalForPrisma.prisma = prisma;
