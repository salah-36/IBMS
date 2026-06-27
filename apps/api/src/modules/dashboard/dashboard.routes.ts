import { Router } from "express";
import { asyncHandler, ok } from "../../lib/http.js";
import { grantsPermission, requireAuth, requirePermission } from "../../middleware/auth.js";
import { getDashboard } from "./dashboard.service.js";

export const dashboardRouter = Router();

dashboardRouter.get("/", requireAuth, requirePermission("dashboard:read"), asyncHandler(async (req, res) => {
  ok(res, await getDashboard(req.user!.organizationId, {
    finance: grantsPermission(req.user!.permissions, "accounting:read"),
    people: grantsPermission(req.user!.permissions, "employees:read"),
    ai: grantsPermission(req.user!.permissions, "ai:read")
  }));
}));
