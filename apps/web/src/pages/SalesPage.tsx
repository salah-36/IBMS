import { FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, Download, FilePlus2, ReceiptText, Save } from "lucide-react";
import { apiRequest, downloadApiFile } from "../lib/api";
import { formToJson } from "../lib/form";
import { formatDate, formatMoney } from "../lib/format";
import { useAuth } from "../state/auth";
import { useToast } from "../components/ToastProvider";
import { SectionHeader } from "../components/SectionHeader";
import { StatusBadge } from "../components/StatusBadge";
import { EmptyState, ErrorPanel, LoadingPanel, MutationError } from "../components/AsyncState";

type Page<T> = { items: T[]; total: number };
type Customer = { id: string; companyName?: string; firstName: string; lastName: string };
type Product = { id: string; name: string; sku: string; unitPrice: string; taxRate: string; stockQuantity: number };
type Invoice = { id: string; invoiceNumber: string; status: string; total: string; paidTotal: string; dueDate: string; customer: Customer; pdfUrl?: string };
type Order = { id: string; orderNumber: string; status: string; total: string; createdAt: string; customer: Customer };

function customerName(customer: Customer) {
  return customer.companyName ?? `${customer.firstName} ${customer.lastName}`;
}

export function SalesPage() {
  const { accessToken, user, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canWrite = hasPermission("sales:write");
  const orders = useQuery({ queryKey: ["sales", "orders"], queryFn: async () => (await apiRequest<Page<Order>>("/sales/orders?pageSize=20", { token: accessToken })).data });
  const invoices = useQuery({ queryKey: ["sales", "invoices"], queryFn: async () => (await apiRequest<Page<Invoice>>("/sales/invoices?pageSize=20", { token: accessToken })).data });
  const customers = useQuery({ queryKey: ["crm", "customers", "sales"], queryFn: async () => (await apiRequest<Page<Customer>>("/crm/customers?pageSize=100", { token: accessToken })).data });
  const products = useQuery({ queryKey: ["inventory", "products", "sales"], queryFn: async () => (await apiRequest<Page<Product>>("/inventory/products?pageSize=100", { token: accessToken })).data });

  const refreshSales = () => {
    void queryClient.invalidateQueries({ queryKey: ["sales"] });
    void queryClient.invalidateQueries({ queryKey: ["inventory"] });
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  };
  const createOrder = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest<Order>("/sales/orders", { method: "POST", token: accessToken, body }),
    onSuccess: () => { refreshSales(); toast.success("Sales order created."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const createInvoice = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest<Invoice>("/sales/invoices", { method: "POST", token: accessToken, body }),
    onSuccess: () => { refreshSales(); toast.success("Invoice created."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const createPayment = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest("/sales/payments", { method: "POST", token: accessToken, body }),
    onSuccess: () => { refreshSales(); toast.success("Payment posted."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const createInvoiceFromOrder = useMutation({
    mutationFn: async (orderId: string) => apiRequest(`/sales/orders/${orderId}/invoice`, { method: "POST", token: accessToken }),
    onSuccess: () => { refreshSales(); toast.success("Invoice generated from order."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const storePdf = useMutation({
    mutationFn: async (invoiceId: string) => apiRequest(`/sales/invoices/${invoiceId}/pdf/store`, { method: "POST", token: accessToken }),
    onSuccess: () => { refreshSales(); toast.success("Invoice PDF stored securely."); },
    onError: (error: Error) => toast.error(error.message)
  });

  function onCreateOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = formToJson(event.currentTarget);
    createOrder.mutate({
      customerId: form.customerId,
      status: form.status,
      lines: [{ productId: form.productId, quantity: form.quantity }]
    });
    event.currentTarget.reset();
  }

  function onCreateInvoice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = formToJson(event.currentTarget);
    createInvoice.mutate({
      customerId: form.customerId,
      status: "SENT",
      dueDate: form.dueDate,
      lines: [{ description: form.description, quantity: form.quantity, unitPrice: form.unitPrice, taxRate: Number(form.taxRate ?? 0) / 100 }]
    });
    event.currentTarget.reset();
  }

  function onCreatePayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createPayment.mutate(formToJson(event.currentTarget));
    event.currentTarget.reset();
  }

  async function downloadPdf(invoiceId: string) {
    try {
      await downloadApiFile(`/sales/invoices/${invoiceId}/pdf`, accessToken);
      toast.success("Invoice PDF downloaded.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Invoice download failed.");
    }
  }

  if (orders.isLoading || invoices.isLoading || customers.isLoading || products.isLoading) return <LoadingPanel label="Loading sales" />;
  if (orders.isError || invoices.isError || customers.isError || products.isError) return <ErrorPanel error={orders.error ?? invoices.error ?? customers.error ?? products.error} title="Sales could not load" />;

  return (
    <div className="space-y-6">
      <SectionHeader title="Sales & Invoicing" description="Create orders and invoices, collect payments, and download customer-ready PDFs." />

      {canWrite ? (
        <section className="grid gap-4 xl:grid-cols-2">
          <form className="panel p-5" onSubmit={onCreateOrder}>
            <div className="mb-4 flex items-center gap-2"><ReceiptText size={18} className="text-blue-600" /><h2 className="text-base font-semibold text-slate-950">Create Sales Order</h2></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <select className="field" name="customerId" aria-label="Order customer" required><option value="">Customer</option>{customers.data?.items.map((customer) => <option key={customer.id} value={customer.id}>{customerName(customer)}</option>)}</select>
              <select className="field" name="productId" aria-label="Order product" required><option value="">Product</option>{products.data?.items.map((product) => <option key={product.id} value={product.id}>{product.name} ({product.stockQuantity} available)</option>)}</select>
              <input className="field" name="quantity" type="number" min="1" defaultValue="1" aria-label="Order quantity" required />
              <select className="field" name="status" defaultValue="CONFIRMED" aria-label="Order status"><option>DRAFT</option><option>CONFIRMED</option></select>
              <MutationError error={createOrder.error} />
              <button className="btn-primary sm:col-span-2" disabled={createOrder.isPending}><Save size={16} />Create order</button>
            </div>
          </form>

          <form className="panel p-5" onSubmit={onCreateInvoice}>
            <div className="mb-4 flex items-center gap-2"><FilePlus2 size={18} className="text-emerald-600" /><h2 className="text-base font-semibold text-slate-950">Create Direct Invoice</h2></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <select className="field" name="customerId" aria-label="Invoice customer" required><option value="">Customer</option>{customers.data?.items.map((customer) => <option key={customer.id} value={customer.id}>{customerName(customer)}</option>)}</select>
              <input className="field" name="dueDate" type="date" aria-label="Invoice due date" required />
              <input className="field sm:col-span-2" name="description" placeholder="Line description" aria-label="Invoice line description" required />
              <input className="field" name="quantity" type="number" min="1" defaultValue="1" aria-label="Invoice quantity" required />
              <input className="field" name="unitPrice" type="number" min="0" step="0.01" placeholder="Unit price" aria-label="Invoice unit price" required />
              <input className="field" name="taxRate" type="number" min="0" max="100" step="0.01" defaultValue="0" aria-label="Invoice tax percent" />
              <MutationError error={createInvoice.error} />
              <button className="btn-primary sm:col-span-2" disabled={createInvoice.isPending}><Save size={16} />Create invoice</button>
            </div>
          </form>
        </section>
      ) : null}

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="panel p-5">
          <h2 className="mb-4 text-base font-semibold text-slate-950">Recent Orders</h2>
          <div className="space-y-3">
            {orders.data?.items.length ? orders.data.items.map((order) => (
              <div key={order.id} className="flex flex-col gap-3 rounded-md border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div><p className="text-sm font-semibold text-slate-950">{order.orderNumber}</p><p className="text-xs text-slate-500">{customerName(order.customer)} - {formatDate(order.createdAt)}</p></div>
                <div className="flex items-center gap-2"><StatusBadge value={order.status} /><span className="text-sm font-semibold">{formatMoney(order.total, user?.organization.currency)}</span>{canWrite ? <button className="btn-secondary h-9" type="button" disabled={createInvoiceFromOrder.isPending} onClick={() => createInvoiceFromOrder.mutate(order.id)}>Invoice</button> : null}</div>
              </div>
            )) : <EmptyState title="No orders yet" description="Create the first sales order above." />}
          </div>
        </div>

        <div className="panel p-5">
          <h2 className="mb-4 text-base font-semibold text-slate-950">Invoices</h2>
          <div className="space-y-3">
            {invoices.data?.items.length ? invoices.data.items.map((invoice) => (
              <div key={invoice.id} className="rounded-md border border-slate-200 p-4">
                <div className="flex items-start justify-between gap-3"><div><p className="text-sm font-semibold text-slate-950">{invoice.invoiceNumber}</p><p className="text-xs text-slate-500">{customerName(invoice.customer)} - Due {formatDate(invoice.dueDate)}</p></div><StatusBadge value={invoice.status} /></div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><span className="font-semibold">{formatMoney(Number(invoice.total) - Number(invoice.paidTotal), user?.organization.currency)} due</span><div className="flex gap-2"><button className="icon-button" aria-label={`Download ${invoice.invoiceNumber} PDF`} onClick={() => void downloadPdf(invoice.id)}><Download size={16} /></button>{canWrite ? <button className="btn-secondary h-10" disabled={storePdf.isPending} onClick={() => storePdf.mutate(invoice.id)}>Store PDF</button> : null}</div></div>
              </div>
            )) : <EmptyState title="No invoices yet" description="Create an invoice or generate one from an order." />}
          </div>
        </div>
      </section>

      {canWrite ? (
        <form className="panel p-5" onSubmit={onCreatePayment}>
          <div className="mb-4 flex items-center gap-2"><CreditCard size={18} className="text-blue-600" /><h2 className="text-base font-semibold text-slate-950">Record Payment</h2></div>
          <div className="grid gap-3 md:grid-cols-5">
            <select className="field" name="customerId" aria-label="Payment customer" required><option value="">Customer</option>{customers.data?.items.map((customer) => <option key={customer.id} value={customer.id}>{customerName(customer)}</option>)}</select>
            <select className="field" name="invoiceId" aria-label="Payment invoice"><option value="">Invoice</option>{invoices.data?.items.map((invoice) => <option key={invoice.id} value={invoice.id}>{invoice.invoiceNumber}</option>)}</select>
            <input className="field" name="amount" type="number" min="0.01" step="0.01" placeholder="Amount" aria-label="Payment amount" required />
            <select className="field" name="method" defaultValue="BANK_TRANSFER" aria-label="Payment method"><option>BANK_TRANSFER</option><option>CASH</option><option>CARD</option><option>MOBILE_MONEY</option><option>OTHER</option></select>
            <button className="btn-primary" disabled={createPayment.isPending}>Post payment</button>
          </div>
          <MutationError error={createPayment.error} />
        </form>
      ) : null}
    </div>
  );
}
