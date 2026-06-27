import type { z } from "zod";
import { prisma } from "../../config/prisma.js";
import { ApiError } from "../../lib/errors.js";
import { nextDocumentNumber } from "../../lib/ids.js";
import { getPagination, pageResult } from "../../lib/pagination.js";
import type { binCreateSchema, cycleCountCompleteSchema, cycleCountCreateSchema, movementCreateSchema, productCreateSchema, productQuerySchema, productUpdateSchema, purchaseOrderCreateSchema, receivePurchaseOrderSchema, supplierCreateSchema, supplierUpdateSchema, transferCreateSchema, warehouseCreateSchema } from "./inventory.schemas.js";

export async function listProducts(organizationId: string, query: z.infer<typeof productQuerySchema>) {
  const pagination = getPagination(query);
  const where = {
    organizationId,
    status: query.status,
    category: query.category,
    OR: pagination.search
      ? [
          { sku: { contains: pagination.search, mode: "insensitive" as const } },
          { barcode: { contains: pagination.search, mode: "insensitive" as const } },
          { name: { contains: pagination.search, mode: "insensitive" as const } }
        ]
      : undefined
  };

  const [allItems, total] = await Promise.all([
    prisma.product.findMany({
      where,
      include: { supplier: true },
      orderBy: [{ stockQuantity: "asc" }, { name: "asc" }],
      skip: query.lowStock ? undefined : pagination.skip,
      take: query.lowStock ? undefined : pagination.take
    }),
    prisma.product.count({ where })
  ]);

  const filtered = query.lowStock ? allItems.filter((product) => product.stockQuantity <= product.reorderLevel) : allItems;
  return pageResult(filtered.slice(0, pagination.pageSize), query.lowStock ? filtered.length : total, pagination.page, pagination.pageSize);
}

export async function createProduct(organizationId: string, input: z.infer<typeof productCreateSchema>) {
  if (input.supplierId) {
    const supplier = await prisma.supplier.findFirst({ where: { id: input.supplierId, organizationId } });
    if (!supplier) throw new ApiError(400, "Supplier does not belong to this organization");
  }

  return prisma.$transaction(async (tx) => {
    const product = await tx.product.create({ data: { organizationId, ...input } });
    const warehouse = await tx.warehouse.findFirst({ where: { organizationId, isActive: true }, orderBy: { createdAt: "asc" } });
    if (warehouse) {
      await tx.inventoryBalance.create({
        data: { organizationId, productId: product.id, warehouseId: warehouse.id, quantity: product.stockQuantity, averageCost: product.costPrice }
      });
    }
    return product;
  });
}

export async function updateProduct(organizationId: string, id: string, input: z.infer<typeof productUpdateSchema>) {
  const product = await prisma.product.findFirst({ where: { id, organizationId } });
  if (!product) throw new ApiError(404, "Product not found");
  return prisma.product.update({ where: { id }, data: input });
}

export async function deleteProduct(organizationId: string, id: string) {
  const product = await prisma.product.findFirst({
    where: { id, organizationId },
    include: {
      _count: { select: { movements: true, orderLines: true, invoiceLines: true, purchaseOrderLines: true } }
    }
  });
  if (!product) throw new ApiError(404, "Product not found");
  const hasHistory = product._count.movements + product._count.orderLines + product._count.invoiceLines + product._count.purchaseOrderLines > 0;
  if (hasHistory) {
    const discontinued = await prisma.product.update({ where: { id }, data: { status: "DISCONTINUED" } });
    return { deleted: false, archived: true, product: discontinued };
  }
  await prisma.product.delete({ where: { id } });
  return { deleted: true, archived: false };
}

export async function listSuppliers(organizationId: string) {
  return prisma.supplier.findMany({
    where: { organizationId },
    orderBy: { name: "asc" },
    include: { _count: { select: { products: true, purchaseOrders: true } } }
  });
}

export async function createSupplier(organizationId: string, input: z.infer<typeof supplierCreateSchema>) {
  return prisma.supplier.create({ data: { organizationId, ...input } });
}

export async function updateSupplier(organizationId: string, id: string, input: z.infer<typeof supplierUpdateSchema>) {
  const supplier = await prisma.supplier.findFirst({ where: { id, organizationId } });
  if (!supplier) throw new ApiError(404, "Supplier not found");
  return prisma.supplier.update({ where: { id }, data: input });
}

export async function deleteSupplier(organizationId: string, id: string) {
  const supplier = await prisma.supplier.findFirst({
    where: { id, organizationId },
    include: { _count: { select: { products: true, purchaseOrders: true } } }
  });
  if (!supplier) throw new ApiError(404, "Supplier not found");
  if (supplier._count.products || supplier._count.purchaseOrders) {
    throw new ApiError(409, "Supplier has linked products or purchase orders and cannot be deleted");
  }
  await prisma.supplier.delete({ where: { id } });
  return { deleted: true };
}

export async function createInventoryMovement(organizationId: string, performedById: string, input: z.infer<typeof movementCreateSchema>) {
  return prisma.$transaction(async (tx) => {
    const [product, warehouseCount] = await Promise.all([
      tx.product.findFirst({ where: { id: input.productId, organizationId } }),
      tx.warehouse.count({ where: { organizationId, isActive: true } })
    ]);
    if (!product) throw new ApiError(404, "Product not found");
    if (warehouseCount && !input.warehouseId) throw new ApiError(400, "warehouseId is required after warehouse tracking is enabled");

    const delta = input.type === "SALE" ? -Math.abs(input.quantity) : input.type === "ADJUSTMENT" ? input.quantity : Math.abs(input.quantity);
    const nextStock = product.stockQuantity + delta;
    if (nextStock < 0) throw new ApiError(400, "Inventory movement would make stock negative");

    const movement = await tx.inventoryMovement.create({
      data: {
        organizationId,
        performedById,
        productId: input.productId,
        warehouseId: input.warehouseId,
        type: input.type,
        quantity: delta,
        unitCost: input.unitCost,
        reference: input.reference,
        reason: input.reason
      }
    });

    await tx.product.update({
      where: { id: product.id },
      data: { stockQuantity: nextStock }
    });

    if (input.warehouseId) {
      const warehouse = await tx.warehouse.findFirst({ where: { id: input.warehouseId, organizationId, isActive: true } });
      if (!warehouse) throw new ApiError(404, "Warehouse not found");
      const balance = await tx.inventoryBalance.findFirst({ where: { organizationId, productId: product.id, warehouseId: warehouse.id, binId: null } });
      if (balance) {
        if (balance.quantity + delta < 0) throw new ApiError(400, "Warehouse movement would make stock negative");
        await tx.inventoryBalance.update({ where: { id: balance.id }, data: { quantity: { increment: delta }, averageCost: input.unitCost ?? balance.averageCost } });
      } else if (delta >= 0) {
        await tx.inventoryBalance.create({ data: { organizationId, productId: product.id, warehouseId: warehouse.id, quantity: delta, averageCost: input.unitCost ?? product.costPrice } });
      } else {
        throw new ApiError(400, "Warehouse does not have enough stock");
      }
    }

    return movement;
  });
}

export async function listMovements(organizationId: string, productId?: string) {
  return prisma.inventoryMovement.findMany({
    where: { organizationId, productId },
    include: { product: true, warehouse: true, performedBy: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" },
    take: 100
  });
}

export async function createPurchaseOrder(organizationId: string, input: z.infer<typeof purchaseOrderCreateSchema>) {
  const supplier = await prisma.supplier.findFirst({ where: { id: input.supplierId, organizationId } });
  if (!supplier) throw new ApiError(400, "Supplier does not belong to this organization");

  const productIds = [...new Set(input.lines.map((line) => line.productId))];
  const productCount = await prisma.product.count({ where: { organizationId, id: { in: productIds } } });
  if (productCount !== productIds.length) throw new ApiError(400, "One or more products do not belong to this organization");

  const subtotal = input.lines.reduce((sum, line) => sum + line.quantity * line.unitCost, 0);
  return prisma.purchaseOrder.create({
    data: {
      organizationId,
      supplierId: input.supplierId,
      poNumber: nextDocumentNumber("PO"),
      status: "ORDERED",
      expectedAt: input.expectedAt,
      subtotal,
      taxTotal: 0,
      total: subtotal,
      lines: {
        create: input.lines.map((line) => ({
          productId: line.productId,
          quantity: line.quantity,
          unitCost: line.unitCost,
          lineTotal: line.quantity * line.unitCost
        }))
      }
    },
    include: { supplier: true, lines: { include: { product: true } } }
  });
}

export async function listPurchaseOrders(organizationId: string) {
  return prisma.purchaseOrder.findMany({
    where: { organizationId },
    include: { supplier: true, lines: { include: { product: true } } },
    orderBy: { createdAt: "desc" },
    take: 100
  });
}

export async function receivePurchaseOrder(organizationId: string, id: string, performedById: string, input: z.infer<typeof receivePurchaseOrderSchema>) {
  return prisma.$transaction(async (tx) => {
    const purchaseOrder = await tx.purchaseOrder.findFirst({
      where: { id, organizationId },
      include: { lines: true }
    });
    if (!purchaseOrder) throw new ApiError(404, "Purchase order not found");
    const warehouse = await tx.warehouse.findFirst({ where: { organizationId, isActive: true }, orderBy: { createdAt: "asc" } });

    for (const receivedLine of input.receivedLines) {
      const line = purchaseOrder.lines.find((item) => item.id === receivedLine.lineId);
      if (!line) throw new ApiError(400, `Unknown purchase order line ${receivedLine.lineId}`);
      const remaining = line.quantity - line.receivedQuantity;
      if (receivedLine.receivedQuantity > remaining) throw new ApiError(400, "Received quantity exceeds remaining quantity");

      await tx.purchaseOrderLine.update({
        where: { id: line.id },
        data: { receivedQuantity: { increment: receivedLine.receivedQuantity } }
      });
      await tx.product.update({
        where: { id: line.productId },
        data: { stockQuantity: { increment: receivedLine.receivedQuantity } }
      });
      await tx.inventoryMovement.create({
        data: {
          organizationId,
          productId: line.productId,
          warehouseId: warehouse?.id,
          performedById,
          type: "PURCHASE",
          quantity: receivedLine.receivedQuantity,
          unitCost: line.unitCost,
          reference: purchaseOrder.poNumber,
          reason: "Purchase order received"
        }
      });
      if (warehouse) {
        const balance = await tx.inventoryBalance.findFirst({ where: { organizationId, productId: line.productId, warehouseId: warehouse.id, binId: null } });
        if (balance) {
          await tx.inventoryBalance.update({ where: { id: balance.id }, data: { quantity: { increment: receivedLine.receivedQuantity }, averageCost: line.unitCost } });
        } else {
          await tx.inventoryBalance.create({ data: { organizationId, productId: line.productId, warehouseId: warehouse.id, quantity: receivedLine.receivedQuantity, averageCost: line.unitCost } });
        }
      }
    }

    const refreshedLines = await tx.purchaseOrderLine.findMany({ where: { purchaseOrderId: purchaseOrder.id } });
    const fullyReceived = refreshedLines.every((line) => line.receivedQuantity >= line.quantity);
    return tx.purchaseOrder.update({
      where: { id: purchaseOrder.id },
      data: { status: fullyReceived ? "RECEIVED" : "ORDERED" },
      include: { supplier: true, lines: { include: { product: true } } }
    });
  });
}

export async function listWarehouses(organizationId: string) {
  return prisma.warehouse.findMany({
    where: { organizationId },
    include: { bins: true, balances: { include: { product: true, bin: true } } },
    orderBy: { code: "asc" }
  });
}

export async function createWarehouse(organizationId: string, input: z.infer<typeof warehouseCreateSchema>) {
  return prisma.$transaction(async (tx) => {
    const existingCount = await tx.warehouse.count({ where: { organizationId } });
    const warehouse = await tx.warehouse.create({ data: { organizationId, ...input } });
    const products = await tx.product.findMany({ where: { organizationId, status: "ACTIVE" } });
    if (products.length) {
      await tx.inventoryBalance.createMany({
        data: products.map((product) => ({
          organizationId,
          productId: product.id,
          warehouseId: warehouse.id,
          quantity: existingCount === 0 ? product.stockQuantity : 0,
          averageCost: product.costPrice
        }))
      });
    }
    return warehouse;
  });
}

export async function createBin(organizationId: string, input: z.infer<typeof binCreateSchema>) {
  const warehouse = await prisma.warehouse.findFirst({ where: { id: input.warehouseId, organizationId } });
  if (!warehouse) throw new ApiError(404, "Warehouse not found");
  return prisma.binLocation.create({ data: { organizationId, ...input } });
}

export async function listInventoryBalances(organizationId: string) {
  return prisma.inventoryBalance.findMany({
    where: { organizationId },
    include: { product: true, warehouse: true, bin: true },
    orderBy: [{ warehouse: { code: "asc" } }, { product: { sku: "asc" } }]
  });
}

export async function getInventoryValuation(organizationId: string) {
  const products = await prisma.product.findMany({
    where: { organizationId, status: "ACTIVE" },
    orderBy: { sku: "asc" }
  });
  const items = products.map((product) => {
    const quantity = product.stockQuantity;
    const costValue = quantity * Number(product.costPrice);
    const retailValue = quantity * Number(product.unitPrice);
    return { productId: product.id, sku: product.sku, name: product.name, quantity, costValue, retailValue, potentialMargin: retailValue - costValue };
  });
  return {
    generatedAt: new Date(),
    method: "weighted-product-cost",
    items,
    totals: {
      quantity: items.reduce((total, item) => total + item.quantity, 0),
      costValue: items.reduce((total, item) => total + item.costValue, 0),
      retailValue: items.reduce((total, item) => total + item.retailValue, 0),
      potentialMargin: items.reduce((total, item) => total + item.potentialMargin, 0)
    }
  };
}

export async function listTransfers(organizationId: string) {
  return prisma.inventoryTransfer.findMany({
    where: { organizationId },
    include: { product: true },
    orderBy: { createdAt: "desc" },
    take: 100
  });
}

export async function createTransfer(organizationId: string, input: z.infer<typeof transferCreateSchema>) {
  return prisma.$transaction(async (tx) => {
    const [product, source, destination, sourceBalance] = await Promise.all([
      tx.product.findFirst({ where: { id: input.productId, organizationId } }),
      tx.warehouse.findFirst({ where: { id: input.fromWarehouseId, organizationId, isActive: true } }),
      tx.warehouse.findFirst({ where: { id: input.toWarehouseId, organizationId, isActive: true } }),
      tx.inventoryBalance.findFirst({ where: { organizationId, productId: input.productId, warehouseId: input.fromWarehouseId, binId: null } })
    ]);
    if (!product) throw new ApiError(404, "Product not found");
    if (!source || !destination) throw new ApiError(404, "Source or destination warehouse not found");
    if (!sourceBalance || sourceBalance.quantity < input.quantity) throw new ApiError(400, "Source warehouse does not have enough stock");

    await tx.inventoryBalance.update({ where: { id: sourceBalance.id }, data: { quantity: { decrement: input.quantity } } });
    const destinationBalance = await tx.inventoryBalance.findFirst({ where: { organizationId, productId: input.productId, warehouseId: input.toWarehouseId, binId: null } });
    if (destinationBalance) {
      await tx.inventoryBalance.update({ where: { id: destinationBalance.id }, data: { quantity: { increment: input.quantity } } });
    } else {
      await tx.inventoryBalance.create({
        data: { organizationId, productId: input.productId, warehouseId: input.toWarehouseId, quantity: input.quantity, averageCost: product.costPrice }
      });
    }
    return tx.inventoryTransfer.create({
      data: { organizationId, ...input, status: "COMPLETED", completedAt: new Date() },
      include: { product: true }
    });
  });
}

export async function listCycleCounts(organizationId: string) {
  return prisma.cycleCount.findMany({
    where: { organizationId },
    include: { warehouse: true, lines: { include: { product: true } } },
    orderBy: { scheduledAt: "desc" },
    take: 100
  });
}

export async function createCycleCount(organizationId: string, input: z.infer<typeof cycleCountCreateSchema>) {
  const warehouse = await prisma.warehouse.findFirst({
    where: { id: input.warehouseId, organizationId, isActive: true },
    include: { balances: { where: { binId: null } } }
  });
  if (!warehouse) throw new ApiError(404, "Warehouse not found");
  if (!warehouse.balances.length) throw new ApiError(409, "Warehouse has no inventory balances to count");
  return prisma.cycleCount.create({
    data: {
      organizationId,
      warehouseId: warehouse.id,
      scheduledAt: input.scheduledAt,
      notes: input.notes,
      status: "IN_PROGRESS",
      lines: {
        create: warehouse.balances.map((balance) => ({
          productId: balance.productId,
          expectedQuantity: balance.quantity,
          unitCost: balance.averageCost
        }))
      }
    },
    include: { warehouse: true, lines: { include: { product: true } } }
  });
}

export async function completeCycleCount(organizationId: string, id: string, performedById: string, input: z.infer<typeof cycleCountCompleteSchema>) {
  return prisma.$transaction(async (tx) => {
    const cycleCount = await tx.cycleCount.findFirst({
      where: { id, organizationId },
      include: { lines: true }
    });
    if (!cycleCount) throw new ApiError(404, "Cycle count not found");
    if (cycleCount.status === "COMPLETED") throw new ApiError(409, "Cycle count is already complete");
    if (input.lines.length !== cycleCount.lines.length) throw new ApiError(400, "Every cycle count line must be submitted");

    for (const submitted of input.lines) {
      const line = cycleCount.lines.find((candidate) => candidate.id === submitted.lineId);
      if (!line) throw new ApiError(400, `Unknown cycle count line ${submitted.lineId}`);
      const variance = submitted.actualQuantity - line.expectedQuantity;
      await tx.cycleCountLine.update({ where: { id: line.id }, data: { actualQuantity: submitted.actualQuantity, variance } });
      const balance = await tx.inventoryBalance.findFirst({
        where: { organizationId, warehouseId: cycleCount.warehouseId, productId: line.productId, binId: null }
      });
      if (!balance) throw new ApiError(409, `Inventory balance changed while cycle count was open for product ${line.productId}`);
      await tx.inventoryBalance.update({ where: { id: balance.id }, data: { quantity: submitted.actualQuantity } });
      if (variance !== 0) {
        const product = await tx.product.findFirst({ where: { id: line.productId, organizationId } });
        if (!product || product.stockQuantity + variance < 0) throw new ApiError(409, "Cycle count adjustment would make aggregate stock negative");
        await tx.product.update({ where: { id: line.productId }, data: { stockQuantity: { increment: variance } } });
        await tx.inventoryMovement.create({
          data: {
            organizationId,
            productId: line.productId,
            warehouseId: cycleCount.warehouseId,
            performedById,
            type: "ADJUSTMENT",
            quantity: variance,
            unitCost: line.unitCost,
            reference: cycleCount.id,
            reason: "Cycle count adjustment"
          }
        });
      }
    }
    return tx.cycleCount.update({
      where: { id: cycleCount.id },
      data: { status: "COMPLETED", completedAt: new Date() },
      include: { warehouse: true, lines: { include: { product: true } } }
    });
  });
}
