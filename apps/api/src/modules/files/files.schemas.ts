import { z } from "zod";

export const idParamsSchema = z.object({ id: z.string().min(1) });

export const fileUploadSchema = z.object({
  type: z.enum(["RECEIPT", "PRODUCT_IMAGE", "EMPLOYEE_DOCUMENT", "ATTACHMENT", "INVOICE_PDF", "REPORT_EXPORT"]),
  fileName: z.string().trim().min(1).max(180),
  mimeType: z.string().trim().min(3).max(120),
  contentBase64: z.string().min(8)
});
