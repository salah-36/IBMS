import { z } from "zod";
import { paginationQuerySchema } from "../../lib/pagination.js";
import { optionalDate, optionalId, optionalTrimmedString } from "../../lib/validation.js";

export const idParamsSchema = z.object({ id: z.string().min(1) });

export const orderQuerySchema = paginationQuerySchema.extend({
  status: z.enum(["DRAFT", "CONFIRMED", "FULFILLED", "CANCELLED"]).optional()
});

export const orderCreateSchema = z.object({
  customerId: z.string().min(1),
  status: z.enum(["DRAFT", "CONFIRMED"]).default("CONFIRMED"),
  discountTotal: z.coerce.number().min(0).default(0),
  lines: z.array(
    z.object({
      productId: z.string().min(1),
      quantity: z.coerce.number().int().positive(),
      unitPrice: z.coerce.number().min(0).optional(),
      discountTotal: z.coerce.number().min(0).default(0)
    })
  ).min(1)
});

export const invoiceQuerySchema = paginationQuerySchema.extend({
  status: z.enum(["DRAFT", "SENT", "PAID", "OVERDUE", "VOID"]).optional()
});

export const invoiceCreateSchema = z.object({
  customerId: z.string().min(1),
  orderId: optionalId,
  status: z.enum(["DRAFT", "SENT"]).default("SENT"),
  issueDate: z.coerce.date().default(() => new Date()),
  dueDate: z.coerce.date(),
  lines: z.array(
    z.object({
      productId: optionalId,
      description: z.string().trim().min(2),
      quantity: z.coerce.number().int().positive(),
      unitPrice: z.coerce.number().min(0),
      taxRate: z.coerce.number().min(0).max(1).default(0),
      discountTotal: z.coerce.number().min(0).default(0)
    })
  ).min(1)
});

export const paymentCreateSchema = z.object({
  invoiceId: optionalId,
  customerId: z.string().min(1),
  amount: z.coerce.number().positive(),
  method: z.enum(["CASH", "CARD", "BANK_TRANSFER", "MOBILE_MONEY", "OTHER"]),
  paidAt: optionalDate.default(() => new Date()),
  reference: optionalTrimmedString
});
