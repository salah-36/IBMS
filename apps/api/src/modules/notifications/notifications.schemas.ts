import { z } from "zod";
import { optionalId, optionalTrimmedString } from "../../lib/validation.js";

export const idParamsSchema = z.object({ id: z.string().min(1) });

export const notificationCreateSchema = z.object({
  userId: optionalId,
  title: z.string().trim().min(2),
  body: z.string().trim().min(2),
  type: z.enum(["INFO", "WARNING", "ACTION_REQUIRED", "SYSTEM"]).default("INFO"),
  actionUrl: optionalTrimmedString
});
