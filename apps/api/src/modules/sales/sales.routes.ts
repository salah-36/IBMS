import { Router } from "express";
import { prisma } from "../../config/prisma.js";
import { asyncHandler, created, ok } from "../../lib/http.js";
import { requireAuth, requirePermission } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { recordAuditLog } from "../../services/audit.service.js";
import { idParamsSchema, invoiceCreateSchema, invoiceQuerySchema, orderCreateSchema, orderQuerySchema, paymentCreateSchema } from "./sales.schemas.js";
import * as salesService from "./sales.service.js";

export const salesRouter = Router();

salesRouter.use(requireAuth, requirePermission("sales:read"));

async function userDocumentPreferences(userId: string) {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { preferredLanguage: true, preferredCurrency: true, preferredTimezone: true, preferredDateFormat: true }
  });
  return {
    language: user.preferredLanguage,
    currency: user.preferredCurrency,
    timezone: user.preferredTimezone,
    dateFormat: user.preferredDateFormat
  };
}

salesRouter.get("/orders", validate({ query: orderQuerySchema }), asyncHandler(async (req, res) => {
  ok(res, await salesService.listOrders(req.user!.organizationId, req.query as any));
}));

salesRouter.post("/orders", requirePermission("sales:write"), validate({ body: orderCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await salesService.createOrder(req.user!.organizationId, req.user!.id, req.body));
}));

salesRouter.get("/invoices", validate({ query: invoiceQuerySchema }), asyncHandler(async (req, res) => {
  ok(res, await salesService.listInvoices(req.user!.organizationId, req.query as any));
}));

salesRouter.post("/invoices", requirePermission("sales:write"), validate({ body: invoiceCreateSchema }), asyncHandler(async (req, res) => {
  const invoice = await salesService.createInvoice(req.user!.organizationId, req.body);
  await recordAuditLog({
    organizationId: req.user!.organizationId,
    actorUserId: req.user!.id,
    action: "invoice.create",
    entityType: "Invoice",
    entityId: invoice.id,
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
    requestId: req.requestId
  });
  created(res, invoice);
}));

salesRouter.post("/orders/:id/invoice", requirePermission("sales:write"), validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  const invoice = await salesService.createInvoiceFromOrder(req.user!.organizationId, String(req.params.id));
  await recordAuditLog({
    organizationId: req.user!.organizationId,
    actorUserId: req.user!.id,
    action: "invoice.create_from_order",
    entityType: "Invoice",
    entityId: invoice.id,
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
    requestId: req.requestId,
    metadata: { orderId: String(req.params.id) }
  });
  created(res, invoice);
}));

salesRouter.post("/payments", requirePermission("sales:write"), validate({ body: paymentCreateSchema }), asyncHandler(async (req, res) => {
  const payment = await salesService.createPayment(req.user!.organizationId, req.body);
  await recordAuditLog({
    organizationId: req.user!.organizationId,
    actorUserId: req.user!.id,
    action: "payment.create",
    entityType: "Payment",
    entityId: payment.id,
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
    requestId: req.requestId,
    metadata: { invoiceId: payment.invoiceId, customerId: payment.customerId, amount: Number(payment.amount) }
  });
  created(res, payment);
}));

salesRouter.get("/invoices/:id/pdf", validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  const pdf = await salesService.renderInvoicePdf(req.user!.organizationId, String(req.params.id), await userDocumentPreferences(req.user!.id));
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${pdf.invoiceNumber}.pdf"`);
  res.end(pdf.buffer);
}));

salesRouter.post("/invoices/:id/pdf/store", requirePermission("sales:write"), validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  const result = await salesService.storeInvoicePdf(req.user!.organizationId, req.user!.id, String(req.params.id), await userDocumentPreferences(req.user!.id));
  await recordAuditLog({
    organizationId: req.user!.organizationId,
    actorUserId: req.user!.id,
    action: "invoice.pdf_stored",
    entityType: "Invoice",
    entityId: result.invoice.id,
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
    requestId: req.requestId,
    metadata: { fileAssetId: result.asset.id, sizeBytes: result.asset.sizeBytes }
  });
  ok(res, result);
}));
