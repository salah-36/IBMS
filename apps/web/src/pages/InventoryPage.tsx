import { FormEvent, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft, Barcode, Boxes, Pencil, Plus, ShoppingCart, Trash2, Warehouse } from "lucide-react";
import { apiRequest } from "../lib/api";
import { formToJson } from "../lib/form";
import { formatMoney } from "../lib/format";
import { useAuth } from "../state/auth";
import { SectionHeader } from "../components/SectionHeader";
import { StatusBadge } from "../components/StatusBadge";
import { EmptyState, ErrorPanel, LoadingPanel, MutationError } from "../components/AsyncState";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useToast } from "../components/ToastProvider";

type Page<T> = { items: T[]; total: number };
type Supplier = { id: string; name: string; contactName?: string; email?: string };
type Product = { id: string; sku: string; barcode?: string; name: string; category: string; unitPrice: string; costPrice: string; stockQuantity: number; reorderLevel: number; status: string; supplier?: Supplier };
type WarehouseRecord = { id: string; code: string; name: string; isDefault: boolean };
type InventoryBalance = { id: string; quantity: number; averageCost: string; product: Product; warehouse: WarehouseRecord };
type PurchaseOrder = { id: string; orderNumber: string; status: string; total: string; createdAt: string; supplier: Supplier; lines: Array<{ id: string; quantity: number; receivedQuantity: number; product: Product }> };
type InventoryTransfer = { id: string; quantity: number; status: string; reference?: string; createdAt: string; product: Product };

export function InventoryPage() {
  const { accessToken, user, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canWrite = hasPermission("inventory:write");
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [deletingSupplier, setDeletingSupplier] = useState<Supplier | null>(null);
  const products = useQuery({
    queryKey: ["inventory", "products"],
    queryFn: async () => (await apiRequest<Page<Product>>("/inventory/products?pageSize=20", { token: accessToken })).data
  });
  const suppliers = useQuery({
    queryKey: ["inventory", "suppliers"],
    queryFn: async () => (await apiRequest<Supplier[]>("/inventory/suppliers", { token: accessToken })).data
  });
  const warehouses = useQuery({
    queryKey: ["inventory", "warehouses"],
    queryFn: async () => (await apiRequest<WarehouseRecord[]>("/inventory/warehouses", { token: accessToken })).data
  });
  const balances = useQuery({
    queryKey: ["inventory", "balances"],
    queryFn: async () => (await apiRequest<InventoryBalance[]>("/inventory/balances", { token: accessToken })).data
  });
  const purchaseOrders = useQuery({ queryKey: ["inventory", "purchase-orders"], queryFn: async () => (await apiRequest<PurchaseOrder[]>("/inventory/purchase-orders", { token: accessToken })).data });
  const transfers = useQuery({ queryKey: ["inventory", "transfers"], queryFn: async () => (await apiRequest<InventoryTransfer[]>("/inventory/transfers", { token: accessToken })).data });
  const refresh = () => { void queryClient.invalidateQueries({ queryKey: ["inventory"] }); void queryClient.invalidateQueries({ queryKey: ["dashboard"] }); };
  const createProduct = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest<Product>("/inventory/products", { method: "POST", token: accessToken, body }),
    onSuccess: () => { refresh(); toast.success("Product created."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const updateProduct = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: Record<string, unknown> }) => apiRequest<Product>(`/inventory/products/${id}`, { method: "PATCH", token: accessToken, body }),
    onSuccess: () => { setEditingProduct(null); refresh(); toast.success("Product updated."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const deleteProduct = useMutation({
    mutationFn: async (id: string) => apiRequest(`/inventory/products/${id}`, { method: "DELETE", token: accessToken }),
    onSuccess: () => { setDeletingProduct(null); refresh(); toast.success("Product deleted or discontinued."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const createWarehouse = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest<WarehouseRecord>("/inventory/warehouses", { method: "POST", token: accessToken, body }),
    onSuccess: () => { refresh(); toast.success("Warehouse created."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const createSupplier = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest<Supplier>("/inventory/suppliers", { method: "POST", token: accessToken, body }),
    onSuccess: () => { refresh(); toast.success("Supplier created."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const deleteSupplier = useMutation({
    mutationFn: async (id: string) => apiRequest(`/inventory/suppliers/${id}`, { method: "DELETE", token: accessToken }),
    onSuccess: () => { setDeletingSupplier(null); refresh(); toast.success("Supplier deleted."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const createPurchaseOrder = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest("/inventory/purchase-orders", { method: "POST", token: accessToken, body }),
    onSuccess: () => { refresh(); toast.success("Purchase order created."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const receivePurchaseOrder = useMutation({
    mutationFn: async (order: PurchaseOrder) => apiRequest(`/inventory/purchase-orders/${order.id}/receive`, { method: "POST", token: accessToken, body: { receivedLines: order.lines.filter((line) => line.receivedQuantity < line.quantity).map((line) => ({ lineId: line.id, receivedQuantity: line.quantity - line.receivedQuantity })) } }),
    onSuccess: () => { refresh(); toast.success("Purchase order received and stock updated."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const createTransfer = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest("/inventory/transfers", { method: "POST", token: accessToken, body }),
    onSuccess: () => { refresh(); toast.success("Stock transferred."); },
    onError: (error: Error) => toast.error(error.message)
  });

  function onCreateProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = formToJson(event.currentTarget);
    if (editingProduct) updateProduct.mutate({ id: editingProduct.id, body });
    else { createProduct.mutate(body); event.currentTarget.reset(); }
  }

  function onCreateWarehouse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createWarehouse.mutate(formToJson(event.currentTarget));
    event.currentTarget.reset();
  }

  function onCreateSupplier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createSupplier.mutate(formToJson(event.currentTarget));
    event.currentTarget.reset();
  }

  function onCreatePurchaseOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = formToJson(event.currentTarget);
    createPurchaseOrder.mutate({ supplierId: form.supplierId, expectedAt: form.expectedAt, lines: [{ productId: form.productId, quantity: form.quantity, unitCost: form.unitCost }] });
    event.currentTarget.reset();
  }

  function onCreateTransfer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createTransfer.mutate(formToJson(event.currentTarget));
    event.currentTarget.reset();
  }

  if (products.isLoading || suppliers.isLoading || warehouses.isLoading || balances.isLoading || purchaseOrders.isLoading || transfers.isLoading) return <LoadingPanel label="Loading inventory" />;
  if (products.isError) return <ErrorPanel error={products.error} title="Products could not load" />;
  if (suppliers.isError) return <ErrorPanel error={suppliers.error} title="Suppliers could not load" />;
  if (warehouses.isError) return <ErrorPanel error={warehouses.error} title="Warehouses could not load" />;
  if (balances.isError) return <ErrorPanel error={balances.error} title="Inventory balances could not load" />;
  if (purchaseOrders.isError || transfers.isError) return <ErrorPanel error={purchaseOrders.error ?? transfers.error} title="Inventory operations could not load" />;

  return (
    <div className="space-y-6">
      <SectionHeader title="Inventory" description="Products, suppliers, stock levels, reorder alerts, and barcode-ready item records." />

      <section className="grid gap-4 lg:grid-cols-[1.35fr_0.65fr]">
        <div className="panel p-5">
          <div className="mb-4 flex items-center gap-2">
            <Boxes size={18} className="text-blue-600" />
            <h2 className="text-base font-semibold text-slate-950">Product Catalog</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-3 pr-3">SKU</th>
                  <th className="py-3 pr-3">Product</th>
                  <th className="py-3 pr-3">Category</th>
                  <th className="py-3 pr-3 text-right">Stock</th>
                  <th className="py-3 pr-3 text-right">Price</th>{canWrite ? <th className="py-3 text-right">Actions</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.data?.items.map((product) => (
                  <tr key={product.id}>
                    <td className="py-3 pr-3 font-mono text-xs text-slate-500">{product.sku}</td>
                    <td className="py-3 pr-3">
                      <p className="font-medium text-slate-950">{product.name}</p>
                      <p className="mt-1 flex items-center gap-1 text-xs text-slate-500"><Barcode size={13} />{product.barcode ?? "No barcode"}</p>
                    </td>
                    <td className="py-3 pr-3 text-slate-500">{product.category}</td>
                    <td className="py-3 pr-3 text-right">
                      <span className={product.stockQuantity <= product.reorderLevel ? "font-semibold text-amber-700" : "font-semibold text-slate-950"}>{product.stockQuantity}</span>
                    </td>
                    <td className="py-3 pr-3 text-right font-semibold text-slate-950">{formatMoney(product.unitPrice, user?.organization.currency)}</td>
                    {canWrite ? <td className="py-3"><div className="flex justify-end gap-2"><button className="icon-button" type="button" aria-label={`Edit ${product.name}`} onClick={() => setEditingProduct(product)}><Pencil size={15} /></button><button className="icon-button text-rose-700" type="button" aria-label={`Delete ${product.name}`} onClick={() => setDeletingProduct(product)}><Trash2 size={15} /></button></div></td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!products.data?.items.length ? <EmptyState title="No products found" description="Add products to begin tracking inventory." /> : null}
        </div>

        {canWrite ? <form key={editingProduct?.id ?? "new"} className="panel p-5" onSubmit={onCreateProduct}>
          <div className="mb-4 flex items-center gap-2">
            <Plus size={18} className="text-blue-600" />
            <h2 className="text-base font-semibold text-slate-950">{editingProduct ? "Edit Product" : "Add Product"}</h2>
          </div>
          <div className="grid gap-3">
            <input className="field" name="sku" placeholder="SKU" aria-label="SKU" defaultValue={editingProduct?.sku} required />
            <input className="field" name="name" placeholder="Product name" aria-label="Product name" defaultValue={editingProduct?.name} required />
            <input className="field" name="barcode" placeholder="Barcode" aria-label="Barcode" defaultValue={editingProduct?.barcode} />
            <input className="field" name="category" placeholder="Category" aria-label="Category" defaultValue={editingProduct?.category} required />
            <select className="field" name="supplierId" defaultValue={editingProduct?.supplier?.id ?? ""} aria-label="Supplier">
              <option value="">No supplier</option>
              {suppliers.data?.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
            </select>
            <div className="grid gap-3 sm:grid-cols-2">
              <input className="field" name="unitPrice" type="number" min="0" step="0.01" placeholder="Unit price" aria-label="Unit price" defaultValue={editingProduct?.unitPrice} required />
              <input className="field" name="costPrice" type="number" min="0" step="0.01" placeholder="Cost price" aria-label="Cost price" defaultValue={editingProduct?.costPrice} required />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input className="field" name="stockQuantity" type="number" min="0" placeholder="Stock" aria-label="Stock quantity" defaultValue={editingProduct?.stockQuantity ?? 0} />
              <input className="field" name="reorderLevel" type="number" min="0" placeholder="Reorder level" aria-label="Reorder level" defaultValue={editingProduct?.reorderLevel ?? 5} />
            </div>
            <MutationError error={createProduct.error} />
            <button className="btn-primary" disabled={createProduct.isPending || updateProduct.isPending}>{editingProduct ? "Update product" : "Save product"}</button>{editingProduct ? <button className="btn-secondary" type="button" onClick={() => setEditingProduct(null)}>Cancel edit</button> : null}
          </div>
        </form> : null}
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        {products.data?.items.filter((product) => product.stockQuantity <= product.reorderLevel).slice(0, 3).map((product) => (
          <article key={product.id} className="panel p-4">
            <div className="flex items-center justify-between">
              <StatusBadge value="LOW" />
              <span className="text-sm font-semibold text-slate-950">{product.stockQuantity}/{product.reorderLevel}</span>
            </div>
            <h3 className="mt-3 text-sm font-semibold text-slate-950">{product.name}</h3>
            <p className="mt-1 text-xs text-slate-500">{product.supplier?.name ?? "No supplier assigned"}</p>
          </article>
        ))}
      </section>

      <section className="grid gap-4 lg:grid-cols-[1fr_0.8fr]">
        <div className="panel p-5">
          <div className="mb-4 flex items-center gap-2">
            <Warehouse size={18} className="text-blue-600" />
            <h2 className="text-base font-semibold text-slate-950">Warehouse Balances</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {balances.data?.length ? balances.data.slice(0, 10).map((balance) => (
              <div key={balance.id} className="grid gap-2 py-3 text-sm md:grid-cols-[1fr_auto_auto]">
                <div>
                  <p className="font-medium text-slate-950">{balance.product.name}</p>
                  <p className="font-mono text-xs text-slate-500">{balance.warehouse.code} - {balance.warehouse.name}</p>
                </div>
                <span className="text-slate-500">Average {formatMoney(balance.averageCost, user?.organization.currency)}</span>
                <span className="font-semibold text-slate-950">On hand {balance.quantity}</span>
              </div>
            )) : <EmptyState title="No warehouse balances" description="Warehouse stock balances will appear after receiving or adjusting inventory." />}
          </div>
        </div>

        {canWrite ? <form className="panel p-5" onSubmit={onCreateWarehouse}>
          <h2 className="text-base font-semibold text-slate-950">Create Warehouse</h2>
          <div className="mt-4 grid gap-3">
            <input className="field" name="code" placeholder="Code" aria-label="Warehouse code" required />
            <input className="field" name="name" placeholder="Warehouse name" aria-label="Warehouse name" required />
            <input className="field" name="address" placeholder="Address" aria-label="Warehouse address" />
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" name="isDefault" value="true" />
              Default warehouse
            </label>
            <MutationError error={createWarehouse.error} />
            <button className="btn-primary" disabled={createWarehouse.isPending}>Save warehouse</button>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            {warehouses.data?.map((warehouse) => <StatusBadge key={warehouse.id} value={warehouse.isDefault ? `${warehouse.code} DEFAULT` : warehouse.code} />)}
          </div>
        </form> : null}
      </section>

      <section className="grid gap-4 xl:grid-cols-3">
        <div className="panel p-5">
          <h2 className="text-base font-semibold text-slate-950">Suppliers</h2>
          <div className="mt-4 space-y-2">
            {suppliers.data?.map((supplier) => <div key={supplier.id} className="flex items-center justify-between rounded-md border border-slate-200 p-3"><div><p className="text-sm font-semibold">{supplier.name}</p><p className="text-xs text-slate-500">{supplier.email ?? supplier.contactName ?? "No contact details"}</p></div>{canWrite ? <button className="icon-button text-rose-700" aria-label={`Delete ${supplier.name}`} type="button" onClick={() => setDeletingSupplier(supplier)}><Trash2 size={15} /></button> : null}</div>)}
            {!suppliers.data?.length ? <EmptyState title="No suppliers" description="Create a supplier before raising purchase orders." /> : null}
          </div>
          {canWrite ? <form className="mt-4 grid gap-3 border-t border-slate-200 pt-4" onSubmit={onCreateSupplier}><input className="field" name="name" placeholder="Supplier name" aria-label="Supplier name" required /><input className="field" name="contactName" placeholder="Contact name" aria-label="Supplier contact" /><input className="field" name="email" type="email" placeholder="Email" aria-label="Supplier email" /><button className="btn-primary" disabled={createSupplier.isPending}>Create supplier</button></form> : null}
        </div>

        {canWrite ? <form className="panel p-5" onSubmit={onCreatePurchaseOrder}>
          <div className="flex items-center gap-2"><ShoppingCart size={18} className="text-blue-600" /><h2 className="text-base font-semibold">Create Purchase Order</h2></div>
          <div className="mt-4 grid gap-3"><select className="field" name="supplierId" aria-label="Purchase order supplier" required><option value="">Supplier</option>{suppliers.data?.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select><select className="field" name="productId" aria-label="Purchase order product" required><option value="">Product</option>{products.data?.items.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select><div className="grid grid-cols-2 gap-3"><input className="field" name="quantity" type="number" min="1" defaultValue="1" aria-label="Purchase quantity" required /><input className="field" name="unitCost" type="number" min="0" step="0.01" placeholder="Unit cost" aria-label="Purchase unit cost" required /></div><input className="field" name="expectedAt" type="date" aria-label="Expected date" /><button className="btn-primary" disabled={createPurchaseOrder.isPending}>Create purchase order</button></div>
        </form> : null}

        {canWrite ? <form className="panel p-5" onSubmit={onCreateTransfer}>
          <div className="flex items-center gap-2"><ArrowRightLeft size={18} className="text-blue-600" /><h2 className="text-base font-semibold">Transfer Stock</h2></div>
          <div className="mt-4 grid gap-3"><select className="field" name="productId" aria-label="Transfer product" required><option value="">Product</option>{products.data?.items.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select><select className="field" name="fromWarehouseId" aria-label="Source warehouse" required><option value="">From warehouse</option>{warehouses.data?.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.code} - {warehouse.name}</option>)}</select><select className="field" name="toWarehouseId" aria-label="Destination warehouse" required><option value="">To warehouse</option>{warehouses.data?.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.code} - {warehouse.name}</option>)}</select><input className="field" name="quantity" type="number" min="1" defaultValue="1" aria-label="Transfer quantity" required /><input className="field" name="reference" placeholder="Reference" aria-label="Transfer reference" /><button className="btn-primary" disabled={createTransfer.isPending}>Transfer stock</button></div>
        </form> : null}
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="panel p-5"><h2 className="text-base font-semibold">Purchase Orders</h2><div className="mt-4 space-y-3">{purchaseOrders.data?.map((order) => <article key={order.id} className="rounded-md border border-slate-200 p-4"><div className="flex items-center justify-between gap-2"><div><p className="font-semibold">{order.orderNumber}</p><p className="text-xs text-slate-500">{order.supplier.name} - {formatMoney(order.total, user?.organization.currency)}</p></div><div className="flex items-center gap-2"><StatusBadge value={order.status} />{canWrite && order.lines.some((line) => line.receivedQuantity < line.quantity) ? <button className="btn-secondary" type="button" disabled={receivePurchaseOrder.isPending} onClick={() => receivePurchaseOrder.mutate(order)}>Receive all</button> : null}</div></div></article>)}{!purchaseOrders.data?.length ? <EmptyState title="No purchase orders" description="Purchase orders will appear here." /> : null}</div></div>
        <div className="panel p-5"><h2 className="text-base font-semibold">Stock Transfer History</h2><div className="mt-4 space-y-3">{transfers.data?.map((transfer) => <article key={transfer.id} className="flex items-center justify-between rounded-md border border-slate-200 p-4"><div><p className="font-semibold">{transfer.product.name}</p><p className="text-xs text-slate-500">{transfer.reference ?? "No reference"} - {transfer.quantity} units</p></div><StatusBadge value={transfer.status} /></article>)}{!transfers.data?.length ? <EmptyState title="No transfers" description="Completed stock transfers will appear here." /> : null}</div></div>
      </section>

      <ConfirmDialog open={Boolean(deletingProduct)} title="Delete product?" description={`${deletingProduct?.name ?? "This product"} will be deleted when possible or discontinued if it has transaction history.`} confirmLabel="Delete product" pending={deleteProduct.isPending} onCancel={() => setDeletingProduct(null)} onConfirm={() => deletingProduct && deleteProduct.mutate(deletingProduct.id)} />
      <ConfirmDialog open={Boolean(deletingSupplier)} title="Delete supplier?" description={`${deletingSupplier?.name ?? "This supplier"} will be permanently deleted if it has no dependent purchase orders.`} confirmLabel="Delete supplier" pending={deleteSupplier.isPending} onCancel={() => setDeletingSupplier(null)} onConfirm={() => deletingSupplier && deleteSupplier.mutate(deletingSupplier.id)} />
      <MutationError error={deleteProduct.error ?? deleteSupplier.error ?? createPurchaseOrder.error ?? receivePurchaseOrder.error ?? createTransfer.error} />
    </div>
  );
}
