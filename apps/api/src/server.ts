import { createServer } from "node:http";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import { createApp } from "./app.js";
import { validateProductionBillingCatalog } from "./modules/billing/billing.service.js";
import { ensureLocalDemoData, ensureReferenceData } from "./services/bootstrap.service.js";
import { logger } from "./services/logger.service.js";
import { initObservability } from "./services/observability.service.js";
import { checkQueueHealth, closeQueueConnections } from "./services/queue.service.js";

initObservability();
const app = createApp();
const server = createServer(app);

try {
  await prisma.$connect();
  logger.info("database_connected", { databaseMode: env.DATABASE_MODE });
  await ensureReferenceData();
  await validateProductionBillingCatalog();
  const queue = await checkQueueHealth();
  if (queue.required && queue.status !== "ok") {
    throw new Error(`Durable job queue is unavailable: ${"error" in queue ? queue.error : queue.status}`);
  }
  if (env.ENABLE_DEMO_DATA) {
    await ensureLocalDemoData();
  }

  server.listen(env.PORT, () => {
    logger.info("api_listening", { url: `http://localhost:${env.PORT}`, health: `http://localhost:${env.PORT}/api/health` });
  });
} catch (error) {
  logger.error("api_startup_failed", { error: error instanceof Error ? { message: error.message, stack: error.stack } : String(error) });
  await prisma.$disconnect();
  process.exit(1);
}

async function shutdown(signal: string) {
  logger.info("api_shutdown_started", { signal });
  server.close(async () => {
    await prisma.$disconnect();
    await closeQueueConnections();
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
