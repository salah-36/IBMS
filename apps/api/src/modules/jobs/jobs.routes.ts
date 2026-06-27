import { Router } from "express";
import { asyncHandler, created, ok } from "../../lib/http.js";
import { requireAuth, requirePermission } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { idParamsSchema, jobCreateSchema } from "./jobs.schemas.js";
import * as jobsService from "./jobs.service.js";

export const jobsRouter = Router();

jobsRouter.use(requireAuth, requirePermission("admin:*"));

function auditContext(req: import("express").Request) {
  return {
    organizationId: req.user!.organizationId,
    actorUserId: req.user!.id,
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
    requestId: req.requestId
  };
}

jobsRouter.get("/", asyncHandler(async (req, res) => {
  ok(res, await jobsService.listJobs(req.user!.organizationId));
}));

jobsRouter.post("/", validate({ body: jobCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await jobsService.createJob(req.user!.organizationId, req.body, auditContext(req)));
}));

jobsRouter.post("/:id/retry", validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  ok(res, await jobsService.retryJob(req.user!.organizationId, String(req.params.id), auditContext(req)));
}));
