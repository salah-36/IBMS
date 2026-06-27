import { z } from "zod";

export const idParamsSchema = z.object({ id: z.string().min(1) });

export const workflowCreateSchema = z.object({
  name: z.string().trim().min(2),
  trigger: z.string().trim().min(2),
  isActive: z.boolean().default(true),
  config: z.record(z.unknown()).default({})
});

export const workflowUpdateSchema = workflowCreateSchema.partial().extend({
  status: z.enum(["PENDING", "RUNNING", "COMPLETED", "FAILED"]).optional()
});
