import { z } from "zod";
import { paginationQuerySchema } from "../../lib/pagination.js";
import { optionalDate, optionalEmail, optionalId, optionalTrimmedString } from "../../lib/validation.js";

export const idParamsSchema = z.object({ id: z.string().min(1) });

export const customerQuerySchema = paginationQuerySchema.extend({
  status: z.enum(["ACTIVE", "INACTIVE", "PROSPECT"]).optional()
});

export const customerCreateSchema = z.object({
  companyName: optionalTrimmedString,
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  email: optionalEmail,
  phone: optionalTrimmedString,
  status: z.enum(["ACTIVE", "INACTIVE", "PROSPECT"]).default("PROSPECT"),
  source: optionalTrimmedString,
  address: optionalTrimmedString,
  notes: optionalTrimmedString
});

export const customerUpdateSchema = customerCreateSchema.partial();

export const activityCreateSchema = z.object({
  type: z.string().trim().min(2),
  summary: z.string().trim().min(3),
  dueAt: optionalDate,
  completedAt: optionalDate
});

export const taskCreateSchema = z.object({
  customerId: optionalId,
  title: z.string().trim().min(3),
  type: z.string().trim().min(2).default("follow_up"),
  dueAt: optionalDate
});

export const taskUpdateSchema = taskCreateSchema.partial().extend({
  status: z.enum(["PENDING", "RUNNING", "COMPLETED", "FAILED"]).optional()
});

export const leadQuerySchema = paginationQuerySchema.extend({
  status: z.enum(["NEW", "CONTACTED", "QUALIFIED", "PROPOSAL", "WON", "LOST"]).optional()
});

export const leadCreateSchema = z.object({
  customerId: optionalId,
  ownerId: optionalId,
  title: z.string().trim().min(3),
  value: z.coerce.number().min(0).default(0),
  status: z.enum(["NEW", "CONTACTED", "QUALIFIED", "PROPOSAL", "WON", "LOST"]).default("NEW"),
  probability: z.coerce.number().int().min(0).max(100).default(10),
  nextFollowUpAt: optionalDate,
  notes: optionalTrimmedString
});

export const leadUpdateSchema = leadCreateSchema.partial();
