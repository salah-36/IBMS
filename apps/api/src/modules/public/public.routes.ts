import { Router } from "express";
import { timingSafeEqual } from "node:crypto";
import { prisma } from "../../config/prisma.js";
import { asyncHandler, created, ok } from "../../lib/http.js";
import { publicSubmissionRateLimit } from "../../middleware/security.js";
import { validate } from "../../middleware/validate.js";
import { publicLegalDocuments } from "../../services/legal.service.js";
import { sendMail } from "../../services/mail.service.js";
import { emailDeliveryEventSchema, supportTicketCreateSchema } from "./public.schemas.js";
import { env } from "../../config/env.js";
import { logger } from "../../services/logger.service.js";
import { ApiError } from "../../lib/errors.js";

export const publicRouter = Router();

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#039;"
  })[character]!);
}

function verifyWebhookSecret(value?: string) {
  if (!env.EMAIL_WEBHOOK_SECRET) throw new ApiError(503, "Email delivery webhook is not configured");
  const expected = Buffer.from(env.EMAIL_WEBHOOK_SECRET);
  const provided = Buffer.from(value ?? "");
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
    throw new ApiError(401, "Invalid email delivery webhook secret");
  }
}

publicRouter.get("/plans", asyncHandler(async (_req, res) => {
  const plans = await prisma.subscriptionPlan.findMany({
    where: { isActive: true },
    orderBy: { monthlyPrice: "asc" },
    select: {
      code: true,
      name: true,
      description: true,
      currency: true,
      monthlyPrice: true,
      quarterlyPrice: true,
      annualPrice: true,
      features: true
    }
  });
  ok(res, plans);
}));

publicRouter.get("/legal", (_req, res) => {
  ok(res, publicLegalDocuments);
});

publicRouter.post("/support-tickets", publicSubmissionRateLimit, validate({ body: supportTicketCreateSchema }), asyncHandler(async (req, res) => {
  const organization = req.body.organizationSlug
    ? await prisma.organization.findUnique({ where: { slug: req.body.organizationSlug } })
    : null;
  const ticket = await prisma.supportTicket.create({
    data: {
      organizationId: organization?.id,
      name: req.body.name,
      email: req.body.email,
      organizationName: req.body.organizationName ?? organization?.name,
      category: req.body.category,
      subject: req.body.subject,
      message: req.body.message,
      requestId: req.requestId
    },
    select: { id: true, status: true, createdAt: true }
  });
  const emails = [sendMail({
    to: req.body.email,
    subject: `IBMS support request ${ticket.id}`,
    template: "support_confirmation",
    organizationId: organization?.id,
    html: `<p>Hello ${escapeHtml(req.body.name)},</p><p>We received your support request <strong>${ticket.id}</strong>.</p><p>Our team will reply to this email address.</p>`
  })];
  if (env.SUPPORT_EMAIL) {
    emails.push(sendMail({
      to: env.SUPPORT_EMAIL,
      subject: `[${req.body.category}] ${req.body.subject}`,
      template: "support_alert",
      organizationId: organization?.id,
      html: `<p>New support ticket <strong>${ticket.id}</strong></p><p>From: ${escapeHtml(req.body.name)} (${escapeHtml(req.body.email)})</p><p>${escapeHtml(req.body.message)}</p>`
    }));
  }
  const deliveryResults = await Promise.allSettled(emails);
  for (const result of deliveryResults) {
    if (result.status === "rejected") {
      logger.error("support_ticket_email_failed", { ticketId: ticket.id, error: result.reason instanceof Error ? result.reason.message : String(result.reason) });
    }
  }
  created(res, ticket);
}));

publicRouter.post("/email-events", validate({ body: emailDeliveryEventSchema }), asyncHandler(async (req, res) => {
  verifyWebhookSecret(req.get("x-ibms-email-webhook-secret"));
  const message = await prisma.emailMessage.findFirst({ where: { providerMessageId: req.body.providerMessageId } });
  if (!message) throw new ApiError(404, "Email message not found");
  const updated = await prisma.emailMessage.update({
    where: { id: message.id },
    data: {
      status: req.body.status,
      lastError: req.body.error ?? null,
      sentAt: req.body.status === "SENT" ? message.sentAt ?? new Date() : message.sentAt,
      bouncedAt: req.body.status === "BOUNCED" ? new Date() : null
    }
  });
  ok(res, { id: updated.id, status: updated.status });
}));
