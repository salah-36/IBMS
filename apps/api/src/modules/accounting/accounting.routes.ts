import { Router } from "express";
import { asyncHandler, created, ok } from "../../lib/http.js";
import { requireAuth, requirePermission } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { accountCreateSchema, accountingPeriodCreateSchema, expenseCreateSchema, expenseUpdateSchema, idParamsSchema, journalEntryCreateSchema, reconciliationCreateSchema, summaryQuerySchema, transactionQuerySchema } from "./accounting.schemas.js";
import * as accountingService from "./accounting.service.js";

export const accountingRouter = Router();

accountingRouter.use(requireAuth, requirePermission("accounting:read"));

accountingRouter.get("/summary", validate({ query: summaryQuerySchema }), asyncHandler(async (req, res) => {
  ok(res, await accountingService.getFinancialSummary(req.user!.organizationId, req.query as any));
}));

accountingRouter.get("/transactions", validate({ query: transactionQuerySchema }), asyncHandler(async (req, res) => {
  ok(res, await accountingService.listTransactions(req.user!.organizationId, req.query as any));
}));

accountingRouter.get("/expenses", asyncHandler(async (req, res) => {
  ok(res, await accountingService.listExpenses(req.user!.organizationId));
}));

accountingRouter.post("/expenses", requirePermission("accounting:write"), validate({ body: expenseCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await accountingService.createExpense(req.user!.organizationId, req.user!.id, req.body));
}));

accountingRouter.patch("/expenses/:id", requirePermission("accounting:write"), validate({ params: idParamsSchema, body: expenseUpdateSchema }), asyncHandler(async (req, res) => {
  ok(res, await accountingService.updateExpense(req.user!.organizationId, String(req.params.id), req.body));
}));

accountingRouter.delete("/expenses/:id", requirePermission("accounting:write"), validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  ok(res, await accountingService.deleteExpense(req.user!.organizationId, String(req.params.id)));
}));

accountingRouter.get("/accounts", asyncHandler(async (req, res) => {
  ok(res, await accountingService.listAccounts(req.user!.organizationId));
}));

accountingRouter.post("/accounts", requirePermission("accounting:write"), validate({ body: accountCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await accountingService.createAccount(req.user!.organizationId, req.body));
}));

accountingRouter.post("/journal-entries", requirePermission("accounting:write"), validate({ body: journalEntryCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await accountingService.createJournalEntry(req.user!.organizationId, req.body));
}));

accountingRouter.get("/trial-balance", asyncHandler(async (req, res) => {
  ok(res, await accountingService.getTrialBalance(req.user!.organizationId));
}));

accountingRouter.get("/financial-statements", asyncHandler(async (req, res) => {
  ok(res, await accountingService.getFinancialStatements(req.user!.organizationId));
}));

accountingRouter.get("/reconciliations", asyncHandler(async (req, res) => {
  ok(res, await accountingService.listReconciliations(req.user!.organizationId));
}));

accountingRouter.post("/reconciliations", requirePermission("accounting:write"), validate({ body: reconciliationCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await accountingService.createReconciliation(req.user!.organizationId, req.body));
}));

accountingRouter.get("/periods", asyncHandler(async (req, res) => {
  ok(res, await accountingService.listAccountingPeriods(req.user!.organizationId));
}));

accountingRouter.post("/periods", requirePermission("accounting:write"), validate({ body: accountingPeriodCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await accountingService.createAccountingPeriod(req.user!.organizationId, req.body));
}));

accountingRouter.post("/periods/:id/close", requirePermission("accounting:write"), validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  ok(res, await accountingService.closeAccountingPeriod(req.user!.organizationId, String(req.params.id)));
}));
