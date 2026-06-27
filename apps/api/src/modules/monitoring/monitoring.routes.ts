import { Router } from "express";
import { checkDatabase } from "../../config/prisma.js";
import { asyncHandler, ok } from "../../lib/http.js";
import { requireAuth, requirePermission } from "../../middleware/auth.js";
import { getMetricsSnapshot } from "../../services/metrics.service.js";
import { checkQueueHealth } from "../../services/queue.service.js";
import { inspectDatabaseIntegrity } from "../../services/database-integrity.service.js";

export const monitoringRouter = Router();

monitoringRouter.use(requireAuth, requirePermission("admin:*"));

monitoringRouter.get("/", asyncHandler(async (_req, res) => {
  const [database, queue] = await Promise.all([
    checkDatabase()
    .then(() => ({ status: "ok" }))
    .catch((error) => ({ status: "unavailable", error: error instanceof Error ? error.message : String(error) })),
    checkQueueHealth()
  ]);

  ok(res, {
    ...getMetricsSnapshot(),
    database,
    queue
  });
}));

monitoringRouter.get("/integrity", asyncHandler(async (_req, res) => {
  ok(res, await inspectDatabaseIntegrity());
}));
