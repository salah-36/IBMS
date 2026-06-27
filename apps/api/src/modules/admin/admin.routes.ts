import { Router } from "express";
import type { Request } from "express";
import { asyncHandler, created, ok } from "../../lib/http.js";
import { requireAuth, requirePermission } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { adminUsersQuerySchema, exportCreateSchema, idParamsSchema, invitationCreateSchema, organizationSettingsSchema, roleCreateSchema, roleUpdateSchema, supportTicketUpdateSchema, userBulkActionSchema, userSuspendSchema, userUpdateSchema } from "./admin.schemas.js";
import * as adminService from "./admin.service.js";

export const adminRouter = Router();

adminRouter.use(requireAuth, requirePermission("admin:*"));

function auditContext(req: Request) {
  return {
    organizationId: req.user!.organizationId,
    actorUserId: req.user!.id,
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
    requestId: req.requestId
  };
}

adminRouter.get("/overview", asyncHandler(async (req, res) => {
  ok(res, await adminService.getOverview(req.user!.organizationId));
}));

adminRouter.get("/users", validate({ query: adminUsersQuerySchema }), asyncHandler(async (req, res) => {
  ok(res, await adminService.listUsers(req.user!.organizationId, req.query));
}));

adminRouter.get("/users/:id/audit", validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  ok(res, await adminService.getUserAuditHistory(req.user!.organizationId, String(req.params.id)));
}));

adminRouter.patch("/users/:id", validate({ params: idParamsSchema, body: userUpdateSchema }), asyncHandler(async (req, res) => {
  ok(res, await adminService.updateUser(req.user!.organizationId, req.user!.id, String(req.params.id), req.body, auditContext(req)));
}));

adminRouter.post("/users/:id/suspend", validate({ params: idParamsSchema, body: userSuspendSchema }), asyncHandler(async (req, res) => {
  ok(res, await adminService.suspendUser(req.user!.organizationId, req.user!.id, String(req.params.id), req.body, auditContext(req)));
}));

adminRouter.post("/users/:id/reactivate", validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  ok(res, await adminService.reactivateUser(req.user!.organizationId, req.user!.id, String(req.params.id), auditContext(req)));
}));

adminRouter.delete("/users/:id", validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  ok(res, await adminService.softDeleteUser(req.user!.organizationId, req.user!.id, String(req.params.id), auditContext(req)));
}));

adminRouter.post("/users/:id/restore", validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  ok(res, await adminService.restoreUser(req.user!.organizationId, req.user!.id, String(req.params.id), auditContext(req)));
}));

adminRouter.post("/users/bulk", validate({ body: userBulkActionSchema }), asyncHandler(async (req, res) => {
  ok(res, await adminService.bulkUserAction(req.user!.organizationId, req.user!.id, req.body, auditContext(req)));
}));

adminRouter.patch("/organization", validate({ body: organizationSettingsSchema }), asyncHandler(async (req, res) => {
  ok(res, await adminService.updateOrganization(req.user!.organizationId, req.body, auditContext(req)));
}));

adminRouter.post("/invitations", validate({ body: invitationCreateSchema }), asyncHandler(async (req, res) => {
  ok(res, await adminService.createInvitation(req.user!.organizationId, req.body, auditContext(req)), 201);
}));

adminRouter.post("/invitations/:id/revoke", validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  ok(res, await adminService.revokeInvitation(req.user!.organizationId, String(req.params.id), auditContext(req)));
}));

adminRouter.post("/invitations/:id/resend", validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  ok(res, await adminService.resendInvitation(req.user!.organizationId, String(req.params.id), auditContext(req)));
}));

adminRouter.patch("/roles/:id", validate({ params: idParamsSchema, body: roleUpdateSchema }), asyncHandler(async (req, res) => {
  ok(res, await adminService.updateRole(req.user!.organizationId, String(req.params.id), req.body, auditContext(req)));
}));

adminRouter.post("/roles", validate({ body: roleCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await adminService.createRole(req.user!.organizationId, req.body, auditContext(req)));
}));

adminRouter.delete("/roles/:id", validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  ok(res, await adminService.deleteRole(req.user!.organizationId, String(req.params.id), auditContext(req)));
}));

adminRouter.post("/sessions/:id/revoke", validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  ok(res, await adminService.revokeSession(req.user!.organizationId, String(req.params.id), auditContext(req)));
}));

adminRouter.post("/exports", validate({ body: exportCreateSchema }), asyncHandler(async (req, res) => {
  ok(res, await adminService.createDataExport(req.user!.organizationId, req.user!.id, req.body, auditContext(req)), 201);
}));

adminRouter.get("/exports/:id/download", validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  const { exported, download } = await adminService.getDataExportDownload(req.user!.organizationId, String(req.params.id));
  if (download.provider === "s3") {
    res.redirect(download.url);
    return;
  }
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Content-Disposition", `attachment; filename="${exported.id}.json"`);
  download.stream.pipe(res);
}));

adminRouter.patch("/support-tickets/:id", validate({ params: idParamsSchema, body: supportTicketUpdateSchema }), asyncHandler(async (req, res) => {
  ok(res, await adminService.updateSupportTicket(req.user!.organizationId, String(req.params.id), req.body.status, auditContext(req)));
}));
