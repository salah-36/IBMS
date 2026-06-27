import nodemailer from "nodemailer";
import { env, isProduction } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { logger } from "./logger.service.js";
import { durableQueueEnabled, enqueueJobRecord } from "./queue.service.js";

type SendMailInput = {
  to: string;
  subject: string;
  html: string;
  organizationId?: string | null;
  recipientUserId?: string | null;
  template?: string;
};

function createTransporter() {
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) return null;
  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS
    }
  });
}

export async function deliverQueuedEmail(messageId: string) {
  const message = await prisma.emailMessage.findUnique({ where: { id: messageId } });
  if (!message) throw new Error(`Email message ${messageId} does not exist`);
  if (message.status === "SENT") return { messageId, status: "already-sent" };
  const payload = message.payload as { html?: string } | null;
  if (!payload?.html) throw new Error(`Email message ${messageId} has no deliverable payload`);
  const transporter = createTransporter();
  if (!transporter) throw new Error("SMTP provider is not configured");

  try {
    const result = await transporter.sendMail({
      from: env.SMTP_FROM,
      to: message.to,
      subject: message.subject,
      html: payload.html
    });
    await prisma.emailMessage.update({
      where: { id: message.id },
      data: {
        status: "SENT",
        attempts: { increment: 1 },
        sentAt: new Date(),
        lastError: null,
        providerMessageId: typeof result.messageId === "string" ? result.messageId : undefined
      }
    });
    return { messageId, status: "sent", providerMessageId: typeof result.messageId === "string" ? result.messageId : null };
  } catch (error) {
    await prisma.emailMessage.update({
      where: { id: message.id },
      data: {
        status: "FAILED",
        attempts: { increment: 1 },
        lastError: error instanceof Error ? error.message : String(error)
      }
    });
    throw error;
  }
}

export async function sendMail(input: SendMailInput) {
  const message = await prisma.emailMessage.create({
    data: {
      organizationId: input.organizationId ?? undefined,
      recipientUserId: input.recipientUserId ?? undefined,
      to: input.to,
      subject: input.subject,
      template: input.template ?? "transactional",
      status: "QUEUED",
      provider: env.SMTP_HOST ? "smtp" : "console",
      payload: { html: input.html }
    }
  }).catch((error) => {
    logger.warn("email_history_write_failed", { error: error instanceof Error ? error.message : String(error), to: input.to });
    return null;
  });

  if (durableQueueEnabled() && message) {
    const job = await prisma.jobRecord.create({
      data: {
        organizationId: input.organizationId ?? undefined,
        type: "EMAIL",
        name: `Deliver ${input.template ?? "transactional"} email`,
        payload: { emailMessageId: message.id },
        maxAttempts: 5
      }
    });
    try {
      await enqueueJobRecord(job);
      return { messageId: message.id, jobId: job.id, queued: true };
    } catch (error) {
      await prisma.$transaction([
        prisma.jobRecord.update({ where: { id: job.id }, data: { status: "FAILED", lastError: error instanceof Error ? error.message : String(error), deadLetteredAt: new Date() } }),
        prisma.emailMessage.update({ where: { id: message.id }, data: { status: "FAILED", lastError: "Email could not be queued" } })
      ]);
      throw error;
    }
  }

  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) {
    if (isProduction) {
      if (message) {
        await prisma.emailMessage.update({
          where: { id: message.id },
          data: { status: "FAILED", attempts: { increment: 1 }, lastError: "SMTP provider is not configured" }
        });
      }
      throw new Error("SMTP provider is not configured");
    }
    console.info(`[mail:dev] ${input.subject} -> ${input.to}\n${input.html}`);
    if (message) {
      await prisma.emailMessage.update({
        where: { id: message.id },
        data: { status: "SENT", attempts: { increment: 1 }, sentAt: new Date() }
      });
    }
    return { messageId: message?.id, queued: false };
  }

  if (!message) throw new Error("Email history could not be created");
  return { ...(await deliverQueuedEmail(message.id)), queued: false };
}
