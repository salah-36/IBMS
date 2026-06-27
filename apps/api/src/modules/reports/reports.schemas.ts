import { z } from "zod";
import { optionalTrimmedString, optionalUrl } from "../../lib/validation.js";

export const reportCreateSchema = z.object({
  name: z.string().trim().min(2),
  type: z.string().trim().min(2),
  parameters: z.record(z.unknown()).optional(),
  summary: optionalTrimmedString,
  fileUrl: optionalUrl
});
