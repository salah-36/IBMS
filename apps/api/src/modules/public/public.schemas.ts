import { z } from "zod";

export const supportTicketCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  organizationName: z.string().trim().max(160).optional(),
  organizationSlug: z.string().trim().max(120).optional(),
  category: z.enum(["GENERAL", "SALES", "BILLING", "TECHNICAL", "SECURITY", "PRIVACY"]).default("GENERAL"),
  subject: z.string().trim().min(4).max(180),
  message: z.string().trim().min(20).max(5000)
});

export const emailDeliveryEventSchema = z.object({
  providerMessageId: z.string().trim().min(1),
  status: z.enum(["SENT", "FAILED", "BOUNCED"]),
  error: z.string().trim().max(1000).optional()
});
