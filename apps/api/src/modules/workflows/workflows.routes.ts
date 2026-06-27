import { Router } from "express";
import { asyncHandler, created, ok } from "../../lib/http.js";
import { requireAuth, requirePermission } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { idParamsSchema, workflowCreateSchema, workflowUpdateSchema } from "./workflows.schemas.js";
import * as workflowsService from "./workflows.service.js";

export const workflowsRouter = Router();

workflowsRouter.use(requireAuth, requirePermission("workflows:read"));

workflowsRouter.get("/", asyncHandler(async (req, res) => {
  ok(res, await workflowsService.listWorkflows(req.user!.organizationId));
}));

workflowsRouter.post("/", requirePermission("workflows:write"), validate({ body: workflowCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await workflowsService.createWorkflow(req.user!.organizationId, req.body));
}));

workflowsRouter.patch("/:id", requirePermission("workflows:write"), validate({ params: idParamsSchema, body: workflowUpdateSchema }), asyncHandler(async (req, res) => {
  ok(res, await workflowsService.updateWorkflow(req.user!.organizationId, String(req.params.id), req.body));
}));

workflowsRouter.post("/:id/run", requirePermission("workflows:write"), validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  ok(res, await workflowsService.runWorkflow(req.user!.organizationId, String(req.params.id)));
}));

workflowsRouter.delete("/:id", requirePermission("workflows:write"), validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  ok(res, await workflowsService.deleteWorkflow(req.user!.organizationId, String(req.params.id)));
}));
