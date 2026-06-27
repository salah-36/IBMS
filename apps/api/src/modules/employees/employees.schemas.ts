import { z } from "zod";
import { paginationQuerySchema } from "../../lib/pagination.js";
import { optionalDate, optionalId, optionalTrimmedString } from "../../lib/validation.js";

export const idParamsSchema = z.object({ id: z.string().min(1) });

export const employeeQuerySchema = paginationQuerySchema.extend({
  department: z.string().optional(),
  status: z.enum(["ACTIVE", "ON_LEAVE", "TERMINATED"]).optional()
});

export const employeeCreateSchema = z.object({
  userId: optionalId,
  employeeNumber: z.string().trim().min(2),
  firstName: z.string().trim().min(1),
  lastName: z.string().trim().min(1),
  email: z.string().email().toLowerCase(),
  phone: optionalTrimmedString,
  title: z.string().trim().min(2),
  department: z.string().trim().min(2),
  status: z.enum(["ACTIVE", "ON_LEAVE", "TERMINATED"]).default("ACTIVE"),
  hireDate: z.coerce.date(),
  salary: z.coerce.number().min(0),
  managerId: optionalId
});

export const employeeUpdateSchema = employeeCreateSchema.partial();

export const attendanceCreateSchema = z.object({
  employeeId: z.string().min(1),
  date: z.coerce.date(),
  status: z.enum(["PRESENT", "ABSENT", "LATE", "REMOTE"]),
  checkIn: optionalDate,
  checkOut: optionalDate,
  notes: optionalTrimmedString
});

export const performanceReviewCreateSchema = z.object({
  employeeId: z.string().min(1),
  score: z.coerce.number().int().min(0).max(100),
  periodStart: z.coerce.date(),
  periodEnd: z.coerce.date(),
  notes: optionalTrimmedString,
  goals: z.record(z.unknown()).optional()
});

export const payrollRunCreateSchema = z.object({
  periodStart: z.coerce.date(),
  periodEnd: z.coerce.date(),
  deductionRate: z.coerce.number().min(0).max(0.8).default(0.12)
}).refine((value) => value.periodEnd >= value.periodStart, {
  message: "Payroll period end must be after the period start",
  path: ["periodEnd"]
});
