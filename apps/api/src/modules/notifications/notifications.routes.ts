import { Router } from "express";
import { asyncHandler, created, ok } from "../../lib/http.js";
import { requireAuth, requirePermission } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { idParamsSchema, notificationCreateSchema } from "./notifications.schemas.js";
import * as notificationsService from "./notifications.service.js";

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth);

notificationsRouter.get("/", asyncHandler(async (req, res) => {
  ok(res, await notificationsService.listNotifications(req.user!.organizationId, req.user!.id));
}));

notificationsRouter.post("/", requirePermission("notifications:write"), validate({ body: notificationCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await notificationsService.createNotification(req.user!.organizationId, req.body));
}));

notificationsRouter.patch("/:id/read", validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  ok(res, await notificationsService.markRead(req.user!.organizationId, String(req.params.id), req.user!.id));
}));
