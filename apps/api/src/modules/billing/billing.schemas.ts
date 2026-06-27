import { z } from "zod";

export const billingIntervalSchema = z.enum(["monthly", "quarterly", "annual"]);

export const subscriptionChangeSchema = z.object({
  planCode: z.string().trim().min(2),
  interval: billingIntervalSchema.default("monthly")
});

export const webhookEventSchema = z.object({
  id: z.string().optional(),
  type: z.string().min(2),
  data: z.object({ object: z.record(z.unknown()) }).passthrough()
});
