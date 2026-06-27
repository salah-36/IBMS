import { Router } from "express";
import { asyncHandler, created, ok } from "../../lib/http.js";
import { requireAuth, requirePermission } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { subscriptionChangeSchema } from "./billing.schemas.js";
import * as billingService from "./billing.service.js";

export const billingRouter = Router();
export const billingWebhookRouter = Router();

function auditContext(req: import("express").Request) {
  return {
    organizationId: req.user?.organizationId,
    actorUserId: req.user?.id,
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
    requestId: req.requestId
  };
}

billingWebhookRouter.post("/", asyncHandler(async (req, res) => {
  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body ?? {}));
  const parsed = billingService.parseWebhookPayload(rawBody, req.get("stripe-signature"));
  ok(res, await billingService.handleWebhook(parsed));
}));

billingRouter.use(requireAuth, requirePermission("admin:*"));

billingRouter.get("/overview", asyncHandler(async (req, res) => {
  ok(res, await billingService.getBillingOverview(req.user!.organizationId));
}));

billingRouter.post("/checkout", validate({ body: subscriptionChangeSchema }), asyncHandler(async (req, res) => {
  created(res, await billingService.createCheckoutSession(req.user!.organizationId, req.body, auditContext(req)));
}));

billingRouter.post("/portal", asyncHandler(async (req, res) => {
  created(res, await billingService.createBillingPortalSession(req.user!.organizationId, auditContext(req)));
}));

billingRouter.patch("/subscription", validate({ body: subscriptionChangeSchema }), asyncHandler(async (req, res) => {
  ok(res, await billingService.changeSubscription(req.user!.organizationId, req.body, auditContext(req)));
}));

billingRouter.delete("/subscription", asyncHandler(async (req, res) => {
  ok(res, await billingService.cancelSubscription(req.user!.organizationId, auditContext(req)));
}));
