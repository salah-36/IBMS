import express from "express";
import { checkDatabase } from "./config/prisma.js";
import { isProduction } from "./config/env.js";
import { applySecurity } from "./middleware/security.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { requestContext } from "./middleware/request-context.js";
import { accountingRouter } from "./modules/accounting/accounting.routes.js";
import { adminRouter } from "./modules/admin/admin.routes.js";
import { aiRouter } from "./modules/ai/ai.routes.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { billingRouter, billingWebhookRouter } from "./modules/billing/billing.routes.js";
import { crmRouter } from "./modules/crm/crm.routes.js";
import { dashboardRouter } from "./modules/dashboard/dashboard.routes.js";
import { employeesRouter } from "./modules/employees/employees.routes.js";
import { filesRouter } from "./modules/files/files.routes.js";
import { inventoryRouter } from "./modules/inventory/inventory.routes.js";
import { jobsRouter } from "./modules/jobs/jobs.routes.js";
import { monitoringRouter } from "./modules/monitoring/monitoring.routes.js";
import { notificationsRouter } from "./modules/notifications/notifications.routes.js";
import { preferencesRouter } from "./modules/preferences/preferences.routes.js";
import { reportsRouter } from "./modules/reports/reports.routes.js";
import { salesRouter } from "./modules/sales/sales.routes.js";
import { securityRouter } from "./modules/security/security.routes.js";
import { workflowsRouter } from "./modules/workflows/workflows.routes.js";
import { onboardingRouter } from "./modules/onboarding/onboarding.routes.js";
import { publicRouter } from "./modules/public/public.routes.js";
import { checkQueueHealth } from "./services/queue.service.js";
import { env } from "./config/env.js";

export function createApp() {
  const app = express();
  applySecurity(app);
  app.use(requestContext);
  app.use("/api/billing/webhook", express.raw({ type: "application/json", limit: "2mb" }), billingWebhookRouter);
  app.use(express.json({ limit: "8mb" }));

  async function health(_req: express.Request, res: express.Response) {
    const databaseStartedAt = Date.now();
    try {
      await checkDatabase();
      const databaseLatencyMs = Date.now() - databaseStartedAt;
      const queue = await checkQueueHealth();
      const ready = databaseLatencyMs <= env.READINESS_MAX_DB_LATENCY_MS && (!queue.required || queue.status === "ok");
      res.status(ready ? 200 : 503).json({
        status: ready ? "ok" : "degraded",
        service: "ibms-api",
        database: { status: "ok", latencyMs: databaseLatencyMs, thresholdMs: env.READINESS_MAX_DB_LATENCY_MS },
        queue,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      res.status(503).json({
        status: "degraded",
        service: "ibms-api",
        database: { status: "unavailable", latencyMs: Date.now() - databaseStartedAt },
        ...(isProduction ? {} : { error: String(error) }),
        timestamp: new Date().toISOString()
      });
    }
  }

  app.get("/health", health);
  app.get("/api/health", health);
  app.get("/api/health/live", (_req, res) => res.json({ status: "ok", service: "ibms-api", timestamp: new Date().toISOString() }));
  app.get("/api/health/ready", health);

  app.use("/api/auth", authRouter);
  app.use("/api/public", publicRouter);
  app.use("/api/security", securityRouter);
  app.use("/api/billing", billingRouter);
  app.use("/api/dashboard", dashboardRouter);
  app.use("/api/crm", crmRouter);
  app.use("/api/inventory", inventoryRouter);
  app.use("/api/sales", salesRouter);
  app.use("/api/accounting", accountingRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/employees", employeesRouter);
  app.use("/api/files", filesRouter);
  app.use("/api/jobs", jobsRouter);
  app.use("/api/metrics", monitoringRouter);
  app.use("/api/notifications", notificationsRouter);
  app.use("/api/preferences", preferencesRouter);
  app.use("/api/ai", aiRouter);
  app.use("/api/reports", reportsRouter);
  app.use("/api/workflows", workflowsRouter);
  app.use("/api/onboarding", onboardingRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
