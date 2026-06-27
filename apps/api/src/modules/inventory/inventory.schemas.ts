import { z } from "zod";
import { paginationQuerySchema } from "../../lib/pagination.js";
import { optionalDate, optionalEmail, optionalId, optionalTrimmedString } from "../../lib/validation.js";

export const idParamsSchema = z.object({ id: z.string().min(1) });

export const productQuerySchema = paginationQuerySchema.extend({
  category: z.string().optional(),
  status: z.enum(["ACTIVE", "DISCONTINUED"]).optional(),
  lowStock: z.coerce.boolean().optional()
});

export const productCreateSchema = z.object({
  supplierId: optionalId,
  sku: z.string().trim().min(2),
  barcode: optionalTrimmedString,
  name: z.string().trim().min(2),
  description: optionalTrimmedString,
  category: z.string().trim().min(2),
  unitPrice: z.coerce.number().min(0),
  costPrice: z.coerce.number().min(0),
  taxRate: z.coerce.number().min(0).max(1).default(0),
  stockQuantity: z.coerce.number().int().min(0).default(0),
  reorderLevel: z.coerce.number().int().min(0).default(5),
  reorderQuantity: z.coerce.number().int().min(1).default(10),
  status: z.enum(["ACTIVE", "DISCONTINUED"]).default("ACTIVE")
});

export const productUpdateSchema = productCreateSchema.partial();

export const supplierCreateSchema = z.object({
  name: z.string().trim().min(2),
  contactName: optionalTrimmedString,
  email: optionalEmail,
  phone: optionalTrimmedString,
  address: optionalTrimmedString,
  taxId: optionalTrimmedString,
  notes: optionalTrimmedString
});

export const supplierUpdateSchema = supplierCreateSchema.partial();

export const movementCreateSchema = z.object({
  productId: z.string().min(1),
  warehouseId: optionalId,
  type: z.enum(["PURCHASE", "SALE", "ADJUSTMENT", "RETURN"]),
  quantity: z.coerce.number().int(),
  unitCost: z.coerce.number().min(0).optional(),
  reference: optionalTrimmedString,
  reason: optionalTrimmedString
});

export const purchaseOrderCreateSchema = z.object({
  supplierId: z.string().min(1),
  expectedAt: optionalDate,
  lines: z.array(
    z.object({
      productId: z.string().min(1),
      quantity: z.coerce.number().int().positive(),
      unitCost: z.coerce.number().min(0)
    })
  ).min(1)
});

export const receivePurchaseOrderSchema = z.object({
  receivedLines: z.array(
    z.object({
      lineId: z.string().min(1),
      receivedQuantity: z.coerce.number().int().positive()
    })
  ).min(1)
});

export const transferCreateSchema = z.object({
  productId: z.string().min(1),
  fromWarehouseId: z.string().min(1),
  toWarehouseId: z.string().min(1),
  quantity: z.coerce.number().int().positive(),
  reference: optionalTrimmedString
}).refine((value) => value.fromWarehouseId !== value.toWarehouseId, {
  message: "Source and destination warehouses must be different",
  path: ["toWarehouseId"]
});

export const warehouseCreateSchema = z.object({
  code: z.string().trim().min(2),
  name: z.string().trim().min(2),
  address: optionalTrimmedString
});

export const binCreateSchema = z.object({
  warehouseId: z.string().min(1),
  code: z.string().trim().min(1),
  name: optionalTrimmedString
});

export const cycleCountCreateSchema = z.object({
  warehouseId: z.string().min(1),
  scheduledAt: z.coerce.date().default(() => new Date()),
  notes: optionalTrimmedString
});

export const cycleCountCompleteSchema = z.object({
  lines: z.array(z.object({
    lineId: z.string().min(1),
    actualQuantity: z.coerce.number().int().min(0)
  })).min(1)
});
