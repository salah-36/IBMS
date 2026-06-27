import { Router } from "express";
import { asyncHandler, created, ok } from "../../lib/http.js";
import { requireAuth, requirePermission } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { approvalDecisionSchema, approvalRequestSchema, governancePolicySchema } from "./ai.schemas.js";
import { createApprovalRequest, decideApprovalRequest, generateBusinessInsights, getGovernanceOverview, listInsightHistory, updateGovernancePolicy } from "./ai.service.js";

export const aiRouter = Router();

aiRouter.use(requireAuth, requirePermission("ai:read"));

aiRouter.get("/insights", asyncHandler(async (req, res) => {
  ok(res, await generateBusinessInsights({ organizationId: req.user!.organizationId }));
}));

aiRouter.post("/insights/generate", requirePermission("ai:write"), asyncHandler(async (req, res) => {
  ok(res, await generateBusinessInsights({ organizationId: req.user!.organizationId, createdById: req.user!.id, persist: true }), 201);
}));

aiRouter.get("/insights/history", asyncHandler(async (req, res) => {
  ok(res, await listInsightHistory(req.user!.organizationId));
}));

aiRouter.get("/governance", requirePermission("ai:write"), asyncHandler(async (req, res) => {
  ok(res, await getGovernanceOverview(req.user!.organizationId));
}));

aiRouter.patch("/governance", requirePermission("admin:*"), validate({ body: governancePolicySchema }), asyncHandler(async (req, res) => {
  ok(res, await updateGovernancePolicy(req.user!.organizationId, req.body));
}));

aiRouter.post("/approvals", requirePermission("ai:write"), validate({ body: approvalRequestSchema }), asyncHandler(async (req, res) => {
  created(res, await createApprovalRequest(req.user!.organizationId, req.user!.id, req.body));
}));

aiRouter.patch("/approvals/:id", requirePermission("admin:*"), validate({ body: approvalDecisionSchema }), asyncHandler(async (req, res) => {
  ok(res, await decideApprovalRequest(req.user!.organizationId, String(req.params.id), req.user!.id, req.body));
}));
