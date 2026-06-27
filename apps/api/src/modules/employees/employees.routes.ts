import { Router } from "express";
import { asyncHandler, created, ok } from "../../lib/http.js";
import { requireAuth, requirePermission } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { recordAuditLog } from "../../services/audit.service.js";
import { attendanceCreateSchema, employeeCreateSchema, employeeQuerySchema, employeeUpdateSchema, idParamsSchema, payrollRunCreateSchema, performanceReviewCreateSchema } from "./employees.schemas.js";
import * as employeesService from "./employees.service.js";

export const employeesRouter = Router();

employeesRouter.use(requireAuth, requirePermission("employees:read"));

employeesRouter.get("/", validate({ query: employeeQuerySchema }), asyncHandler(async (req, res) => {
  ok(res, await employeesService.listEmployees(req.user!.organizationId, req.query as any));
}));

employeesRouter.post("/", requirePermission("employees:write"), validate({ body: employeeCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await employeesService.createEmployee(req.user!.organizationId, req.body));
}));

employeesRouter.patch("/:id", requirePermission("employees:write"), validate({ params: idParamsSchema, body: employeeUpdateSchema }), asyncHandler(async (req, res) => {
  ok(res, await employeesService.updateEmployee(req.user!.organizationId, String(req.params.id), req.body));
}));

employeesRouter.delete("/:id", requirePermission("employees:write"), validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  ok(res, await employeesService.deleteEmployee(req.user!.organizationId, String(req.params.id)));
}));

employeesRouter.get("/access/roles", requirePermission("employees:read"), asyncHandler(async (req, res) => {
  ok(res, await employeesService.listRoles(req.user!.organizationId));
}));

employeesRouter.post("/attendance", requirePermission("employees:write"), validate({ body: attendanceCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await employeesService.recordAttendance(req.user!.organizationId, req.body));
}));

employeesRouter.get("/attendance", asyncHandler(async (req, res) => {
  ok(res, await employeesService.listAttendance(req.user!.organizationId));
}));

employeesRouter.post("/performance-reviews", requirePermission("employees:write"), validate({ body: performanceReviewCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await employeesService.createPerformanceReview(req.user!.organizationId, req.user!.id, req.body));
}));

employeesRouter.get("/performance-reviews", asyncHandler(async (req, res) => {
  ok(res, await employeesService.listPerformanceReviews(req.user!.organizationId));
}));

employeesRouter.get("/payroll-runs", requirePermission("employees:payroll"), asyncHandler(async (req, res) => {
  ok(res, await employeesService.listPayrollRuns(req.user!.organizationId));
}));

employeesRouter.post("/payroll-runs", requirePermission("employees:payroll"), validate({ body: payrollRunCreateSchema }), asyncHandler(async (req, res) => {
  const payrollRun = await employeesService.createPayrollRun(req.user!.organizationId, req.body);
  await recordAuditLog({
    organizationId: req.user!.organizationId,
    actorUserId: req.user!.id,
    action: "payroll.run",
    entityType: "PayrollRun",
    entityId: payrollRun.id,
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
    requestId: req.requestId,
    metadata: { periodStart: payrollRun.periodStart, periodEnd: payrollRun.periodEnd, totalNet: Number(payrollRun.totalNet) }
  });
  created(res, payrollRun);
}));
