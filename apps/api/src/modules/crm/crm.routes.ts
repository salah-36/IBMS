import { Router } from "express";
import { asyncHandler, created, ok } from "../../lib/http.js";
import { requireAuth, requirePermission } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { activityCreateSchema, customerCreateSchema, customerQuerySchema, customerUpdateSchema, idParamsSchema, leadCreateSchema, leadQuerySchema, leadUpdateSchema, taskCreateSchema, taskUpdateSchema } from "./crm.schemas.js";
import * as crmService from "./crm.service.js";

export const crmRouter = Router();

crmRouter.use(requireAuth, requirePermission("crm:read"));

crmRouter.get("/customers", validate({ query: customerQuerySchema }), asyncHandler(async (req, res) => {
  ok(res, await crmService.listCustomers(req.user!.organizationId, req.query as any));
}));

crmRouter.post("/customers", requirePermission("crm:write"), validate({ body: customerCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await crmService.createCustomer(req.user!.organizationId, req.body));
}));

crmRouter.get("/customers/:id", validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  ok(res, await crmService.getCustomer(req.user!.organizationId, String(req.params.id)));
}));

crmRouter.patch("/customers/:id", requirePermission("crm:write"), validate({ params: idParamsSchema, body: customerUpdateSchema }), asyncHandler(async (req, res) => {
  ok(res, await crmService.updateCustomer(req.user!.organizationId, String(req.params.id), req.body));
}));

crmRouter.delete("/customers/:id", requirePermission("crm:write"), validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  ok(res, await crmService.deleteCustomer(req.user!.organizationId, String(req.params.id)));
}));

crmRouter.post("/customers/:id/activities", requirePermission("crm:write"), validate({ params: idParamsSchema, body: activityCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await crmService.addActivity(req.user!.organizationId, String(req.params.id), req.user!.id, req.body));
}));

crmRouter.get("/tasks", asyncHandler(async (req, res) => {
  ok(res, await crmService.listTasks(req.user!.organizationId));
}));

crmRouter.post("/tasks", requirePermission("crm:write"), validate({ body: taskCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await crmService.createTask(req.user!.organizationId, req.user!.id, req.body));
}));

crmRouter.patch("/tasks/:id", requirePermission("crm:write"), validate({ params: idParamsSchema, body: taskUpdateSchema }), asyncHandler(async (req, res) => {
  ok(res, await crmService.updateTask(req.user!.organizationId, String(req.params.id), req.body));
}));

crmRouter.get("/leads", validate({ query: leadQuerySchema }), asyncHandler(async (req, res) => {
  ok(res, await crmService.listLeads(req.user!.organizationId, req.query as any));
}));

crmRouter.post("/leads", requirePermission("crm:write"), validate({ body: leadCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await crmService.createLead(req.user!.organizationId, req.user!.id, req.body));
}));

crmRouter.patch("/leads/:id", requirePermission("crm:write"), validate({ params: idParamsSchema, body: leadUpdateSchema }), asyncHandler(async (req, res) => {
  ok(res, await crmService.updateLead(req.user!.organizationId, String(req.params.id), req.body));
}));

crmRouter.delete("/leads/:id", requirePermission("crm:write"), validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  ok(res, await crmService.deleteLead(req.user!.organizationId, String(req.params.id)));
}));
