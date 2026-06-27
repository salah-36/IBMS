import { z } from "zod";

export const jobCreateSchema = z.object({
  type: z.enum(["EMAIL", "PDF", "REPORT", "AI", "EXPORT", "NOTIFICATION"]),
  name: z.string().trim().min(2),
  payload: z.record(z.unknown()).default({}),
  scheduledAt: z.coerce.date().optional(),
  maxAttempts: z.coerce.number().int().min(1).max(10).default(3)
});

export const idParamsSchema = z.object({ id: z.string().min(1) });
