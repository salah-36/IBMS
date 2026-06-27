import { Router } from "express";
import { asyncHandler, created, ok } from "../../lib/http.js";
import { requireAuth, requirePermission } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { reportCreateSchema } from "./reports.schemas.js";
import * as reportsService from "./reports.service.js";

export const reportsRouter = Router();

reportsRouter.use(requireAuth, requirePermission("reports:read"));

reportsRouter.get("/", asyncHandler(async (req, res) => {
  ok(res, await reportsService.listReports(req.user!.organizationId));
}));

reportsRouter.post("/", requirePermission("reports:write"), validate({ body: reportCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await reportsService.createReport(req.user!.organizationId, req.user!.id, req.body));
}));

reportsRouter.post("/executive-summary", requirePermission("reports:write"), asyncHandler(async (req, res) => {
  created(res, await reportsService.executiveSummary(req.user!.organizationId, req.user!.id));
}));
