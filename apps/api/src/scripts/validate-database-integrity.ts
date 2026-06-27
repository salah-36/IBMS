import { prisma } from "../config/prisma.js";
import { env } from "../config/env.js";
import { inspectDatabaseIntegrity } from "../services/database-integrity.service.js";

try {
  if (env.NODE_ENV === "production" && env.DATABASE_MODE !== "postgres") {
    throw new Error("Production database validation requires PostgreSQL.");
  }
  await prisma.$connect();
  const report = await inspectDatabaseIntegrity();
  console.log(JSON.stringify(report, null, 2));
  if (report.status !== "ok") process.exitCode = 1;
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
