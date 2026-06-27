import { Router } from "express";
import { asyncHandler, created, ok } from "../../lib/http.js";
import { requireAuth, requirePermission } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { recordAuditLog } from "../../services/audit.service.js";
import { binCreateSchema, cycleCountCompleteSchema, cycleCountCreateSchema, idParamsSchema, movementCreateSchema, productCreateSchema, productQuerySchema, productUpdateSchema, purchaseOrderCreateSchema, receivePurchaseOrderSchema, supplierCreateSchema, supplierUpdateSchema, transferCreateSchema, warehouseCreateSchema } from "./inventory.schemas.js";
import * as inventoryService from "./inventory.service.js";

export const inventoryRouter = Router();

inventoryRouter.use(requireAuth, requirePermission("inventory:read"));

inventoryRouter.get("/products", validate({ query: productQuerySchema }), asyncHandler(async (req, res) => {
  ok(res, await inventoryService.listProducts(req.user!.organizationId, req.query as any));
}));

inventoryRouter.post("/products", requirePermission("inventory:write"), validate({ body: productCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await inventoryService.createProduct(req.user!.organizationId, req.body));
}));

inventoryRouter.patch("/products/:id", requirePermission("inventory:write"), validate({ params: idParamsSchema, body: productUpdateSchema }), asyncHandler(async (req, res) => {
  ok(res, await inventoryService.updateProduct(req.user!.organizationId, String(req.params.id), req.body));
}));

inventoryRouter.delete("/products/:id", requirePermission("inventory:write"), validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  ok(res, await inventoryService.deleteProduct(req.user!.organizationId, String(req.params.id)));
}));

inventoryRouter.get("/suppliers", asyncHandler(async (req, res) => {
  ok(res, await inventoryService.listSuppliers(req.user!.organizationId));
}));

inventoryRouter.post("/suppliers", requirePermission("inventory:write"), validate({ body: supplierCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await inventoryService.createSupplier(req.user!.organizationId, req.body));
}));

inventoryRouter.patch("/suppliers/:id", requirePermission("inventory:write"), validate({ params: idParamsSchema, body: supplierUpdateSchema }), asyncHandler(async (req, res) => {
  ok(res, await inventoryService.updateSupplier(req.user!.organizationId, String(req.params.id), req.body));
}));

inventoryRouter.delete("/suppliers/:id", requirePermission("inventory:write"), validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  ok(res, await inventoryService.deleteSupplier(req.user!.organizationId, String(req.params.id)));
}));

inventoryRouter.get("/movements", asyncHandler(async (req, res) => {
  ok(res, await inventoryService.listMovements(req.user!.organizationId, typeof req.query.productId === "string" ? req.query.productId : undefined));
}));

inventoryRouter.post("/movements", requirePermission("inventory:write"), validate({ body: movementCreateSchema }), asyncHandler(async (req, res) => {
  const movement = await inventoryService.createInventoryMovement(req.user!.organizationId, req.user!.id, req.body);
  await recordAuditLog({
    organizationId: req.user!.organizationId,
    actorUserId: req.user!.id,
    action: "inventory.movement",
    entityType: "InventoryMovement",
    entityId: movement.id,
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
    requestId: req.requestId,
    metadata: { productId: movement.productId, quantity: movement.quantity, type: movement.type }
  });
  created(res, movement);
}));

inventoryRouter.post("/purchase-orders", requirePermission("inventory:write"), validate({ body: purchaseOrderCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await inventoryService.createPurchaseOrder(req.user!.organizationId, req.body));
}));

inventoryRouter.get("/purchase-orders", asyncHandler(async (req, res) => {
  ok(res, await inventoryService.listPurchaseOrders(req.user!.organizationId));
}));

inventoryRouter.post("/purchase-orders/:id/receive", requirePermission("inventory:write"), validate({ params: idParamsSchema, body: receivePurchaseOrderSchema }), asyncHandler(async (req, res) => {
  const purchaseOrder = await inventoryService.receivePurchaseOrder(req.user!.organizationId, String(req.params.id), req.user!.id, req.body);
  await recordAuditLog({
    organizationId: req.user!.organizationId,
    actorUserId: req.user!.id,
    action: "purchase_order.receive",
    entityType: "PurchaseOrder",
    entityId: purchaseOrder.id,
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
    requestId: req.requestId,
    metadata: { status: purchaseOrder.status }
  });
  ok(res, purchaseOrder);
}));

inventoryRouter.get("/warehouses", asyncHandler(async (req, res) => {
  ok(res, await inventoryService.listWarehouses(req.user!.organizationId));
}));

inventoryRouter.post("/warehouses", requirePermission("inventory:write"), validate({ body: warehouseCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await inventoryService.createWarehouse(req.user!.organizationId, req.body));
}));

inventoryRouter.post("/bins", requirePermission("inventory:write"), validate({ body: binCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await inventoryService.createBin(req.user!.organizationId, req.body));
}));

inventoryRouter.get("/balances", asyncHandler(async (req, res) => {
  ok(res, await inventoryService.listInventoryBalances(req.user!.organizationId));
}));

inventoryRouter.get("/valuation", asyncHandler(async (req, res) => {
  ok(res, await inventoryService.getInventoryValuation(req.user!.organizationId));
}));

inventoryRouter.get("/transfers", asyncHandler(async (req, res) => {
  ok(res, await inventoryService.listTransfers(req.user!.organizationId));
}));

inventoryRouter.post("/transfers", requirePermission("inventory:write"), validate({ body: transferCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await inventoryService.createTransfer(req.user!.organizationId, req.body));
}));

inventoryRouter.get("/cycle-counts", asyncHandler(async (req, res) => {
  ok(res, await inventoryService.listCycleCounts(req.user!.organizationId));
}));

inventoryRouter.post("/cycle-counts", requirePermission("inventory:write"), validate({ body: cycleCountCreateSchema }), asyncHandler(async (req, res) => {
  created(res, await inventoryService.createCycleCount(req.user!.organizationId, req.body));
}));

inventoryRouter.post("/cycle-counts/:id/complete", requirePermission("inventory:write"), validate({ params: idParamsSchema, body: cycleCountCompleteSchema }), asyncHandler(async (req, res) => {
  ok(res, await inventoryService.completeCycleCount(req.user!.organizationId, String(req.params.id), req.user!.id, req.body));
}));
