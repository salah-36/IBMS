import { z } from "zod";
import { paginationQuerySchema } from "../../lib/pagination.js";
import { optionalDate, optionalTrimmedString, optionalUrl } from "../../lib/validation.js";

export const summaryQuerySchema = z.object({
  from: optionalDate,
  to: optionalDate
});

export const transactionQuerySchema = paginationQuerySchema.extend({
  type: z.enum(["REVENUE", "EXPENSE", "ADJUSTMENT"]).optional(),
  from: optionalDate,
  to: optionalDate
});

export const expenseCreateSchema = z.object({
  category: z.enum(["OPERATIONS", "PAYROLL", "RENT", "UTILITIES", "SOFTWARE", "MARKETING", "TAX", "OTHER"]),
  vendor: optionalTrimmedString,
  amount: z.coerce.number().positive(),
  taxAmount: z.coerce.number().min(0).default(0),
  expenseDate: z.coerce.date().default(() => new Date()),
  description: z.string().trim().min(3),
  receiptUrl: optionalUrl
});
export const expenseUpdateSchema = expenseCreateSchema.partial();
export const idParamsSchema = z.object({ id: z.string().min(1) });

export const accountCreateSchema = z.object({
  code: z.string().trim().min(2),
  name: z.string().trim().min(2),
  type: z.enum(["ASSET", "LIABILITY", "EQUITY", "REVENUE", "EXPENSE"]),
  parentId: z.string().min(1).optional()
});

export const journalEntryCreateSchema = z.object({
  entryDate: z.coerce.date().default(() => new Date()),
  memo: optionalTrimmedString,
  status: z.enum(["DRAFT", "POSTED"]).default("POSTED"),
  lines: z.array(z.object({
    accountId: z.string().min(1),
    description: optionalTrimmedString,
    debit: z.coerce.number().min(0).default(0),
    credit: z.coerce.number().min(0).default(0)
  })).min(2)
});

export const reconciliationCreateSchema = z.object({
  accountId: z.string().min(1),
  statementDate: z.coerce.date(),
  statementBalance: z.coerce.number(),
  notes: optionalTrimmedString
});

export const accountingPeriodCreateSchema = z.object({
  name: z.string().trim().min(2),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date()
}).refine((value) => value.endsAt > value.startsAt, {
  message: "Period end must be after period start",
  path: ["endsAt"]
});
