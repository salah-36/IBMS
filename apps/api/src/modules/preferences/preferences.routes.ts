import { Router } from "express";
import { asyncHandler, ok } from "../../lib/http.js";
import { requireAuth } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { preferencesUpdateSchema } from "./preferences.schemas.js";
import * as preferencesService from "./preferences.service.js";

export const preferencesRouter = Router();

preferencesRouter.use(requireAuth);

preferencesRouter.get("/", asyncHandler(async (req, res) => {
  ok(res, await preferencesService.getPreferences(req.user!.organizationId, req.user!.id));
}));

preferencesRouter.patch("/", validate({ body: preferencesUpdateSchema }), asyncHandler(async (req, res) => {
  ok(res, await preferencesService.updatePreferences(req.user!.organizationId, req.user!.id, req.body, {
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
    requestId: req.requestId
  }));
}));
