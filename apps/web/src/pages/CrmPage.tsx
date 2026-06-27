import { FormEvent, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock3, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { apiRequest, buildQuery } from "../lib/api";
import { formToJson } from "../lib/form";
import { formatDate, formatMoney } from "../lib/format";
import { useAuth } from "../state/auth";
import { SectionHeader } from "../components/SectionHeader";
import { StatusBadge } from "../components/StatusBadge";
import { EmptyState, ErrorPanel, LoadingPanel, MutationError } from "../components/AsyncState";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useToast } from "../components/ToastProvider";

type Page<T> = { items: T[]; total: number };
type Customer = { id: string; companyName?: string; firstName: string; lastName: string; email?: string; status: string; lifetimeValue: string; updatedAt: string };
type Lead = { id: string; title: string; value: string; status: string; probability: number; nextFollowUpAt?: string; customer?: Customer };
type CrmTask = { id: string; title: string; type: string; status: string; dueAt?: string; customer?: Pick<Customer, "id" | "companyName" | "firstName" | "lastName" | "email"> };

export function CrmPage() {
  const { accessToken, user, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canWrite = hasPermission("crm:write");
  const [search, setSearch] = useState("");
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [deletingCustomer, setDeletingCustomer] = useState<Customer | null>(null);
  const [deletingLead, setDeletingLead] = useState<Lead | null>(null);
  const customers = useQuery({
    queryKey: ["crm", "customers", search],
    queryFn: async () => (await apiRequest<Page<Customer>>(`/crm/customers${buildQuery({ pageSize: 12, search })}`, { token: accessToken })).data
  });
  const leads = useQuery({
    queryKey: ["crm", "leads"],
    queryFn: async () => (await apiRequest<Page<Lead>>("/crm/leads?pageSize=8", { token: accessToken })).data
  });
  const tasks = useQuery({
    queryKey: ["crm", "tasks"],
    queryFn: async () => (await apiRequest<CrmTask[]>("/crm/tasks", { token: accessToken })).data
  });

  const createCustomer = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest<Customer>("/crm/customers", { method: "POST", token: accessToken, body }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["crm"] }); toast.success("Customer created."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const updateCustomer = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: Record<string, unknown> }) => apiRequest<Customer>(`/crm/customers/${id}`, { method: "PATCH", token: accessToken, body }),
    onSuccess: () => { setEditingCustomer(null); queryClient.invalidateQueries({ queryKey: ["crm"] }); toast.success("Customer updated."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const deleteCustomer = useMutation({
    mutationFn: async (id: string) => apiRequest(`/crm/customers/${id}`, { method: "DELETE", token: accessToken }),
    onSuccess: () => { setDeletingCustomer(null); queryClient.invalidateQueries({ queryKey: ["crm"] }); toast.success("Customer deleted."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const createLead = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest<Lead>("/crm/leads", { method: "POST", token: accessToken, body }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["crm", "leads"] }); toast.success("Lead added to the pipeline."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const deleteLead = useMutation({
    mutationFn: async (id: string) => apiRequest(`/crm/leads/${id}`, { method: "DELETE", token: accessToken }),
    onSuccess: () => { setDeletingLead(null); queryClient.invalidateQueries({ queryKey: ["crm", "leads"] }); toast.success("Lead deleted."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const createTask = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest<CrmTask>("/crm/tasks", { method: "POST", token: accessToken, body }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["crm", "tasks"] }); toast.success("Follow-up scheduled."); },
    onError: (error: Error) => toast.error(error.message)
  });

  function onCreateCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = formToJson(event.currentTarget);
    if (editingCustomer) updateCustomer.mutate({ id: editingCustomer.id, body: form });
    else {
      createCustomer.mutate(form);
      event.currentTarget.reset();
    }
  }

  function onCreateTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createTask.mutate(formToJson(event.currentTarget));
    event.currentTarget.reset();
  }

  function onCreateLead(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createLead.mutate(formToJson(event.currentTarget));
    event.currentTarget.reset();
  }

  if (customers.isLoading || leads.isLoading || tasks.isLoading) return <LoadingPanel label="Loading CRM" />;
  if (customers.isError) return <ErrorPanel error={customers.error} title="Customers could not load" />;
  if (leads.isError) return <ErrorPanel error={leads.error} title="Pipeline could not load" />;
  if (tasks.isError) return <ErrorPanel error={tasks.error} title="Follow-ups could not load" />;

  return (
    <div className="space-y-6">
      <SectionHeader title="CRM" description="Customer profiles, pipeline status, contact tracking, and follow-up reminders." />

      <section className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="panel p-5">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-base font-semibold text-slate-950">Customers</h2>
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-2.5 text-slate-400" size={16} />
              <input className="field h-9 pl-9" placeholder="Search customers" aria-label="Search customers" value={search} onChange={(event) => setSearch(event.target.value)} />
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-3 pr-3">Customer</th>
                  <th className="py-3 pr-3">Email</th>
                  <th className="py-3 pr-3">Status</th>
                  <th className="py-3 pr-3 text-right">Lifetime</th>{canWrite ? <th className="py-3 text-right">Actions</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.data?.items.map((customer) => (
                  <tr key={customer.id}>
                    <td className="py-3 pr-3 font-medium text-slate-950">{customer.companyName ?? `${customer.firstName} ${customer.lastName}`}</td>
                    <td className="py-3 pr-3 text-slate-500">{customer.email ?? "No email"}</td>
                    <td className="py-3 pr-3"><StatusBadge value={customer.status} /></td>
                    <td className="py-3 pr-3 text-right font-semibold text-slate-950">{formatMoney(customer.lifetimeValue, user?.organization.currency)}</td>
                    {canWrite ? <td className="py-3"><div className="flex justify-end gap-2"><button className="icon-button" type="button" aria-label={`Edit ${customer.firstName} ${customer.lastName}`} onClick={() => setEditingCustomer(customer)}><Pencil size={15} /></button><button className="icon-button text-rose-700" type="button" aria-label={`Delete ${customer.firstName} ${customer.lastName}`} onClick={() => setDeletingCustomer(customer)}><Trash2 size={15} /></button></div></td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!customers.data?.items.length ? <EmptyState title="No customers found" description="Add a customer or adjust your search." /> : null}
        </div>

        {canWrite ? <form key={editingCustomer?.id ?? "new"} className="panel p-5" onSubmit={onCreateCustomer}>
          <div className="mb-4 flex items-center gap-2">
            <Plus size={18} className="text-blue-600" />
            <h2 className="text-base font-semibold text-slate-950">{editingCustomer ? "Edit Customer" : "New Customer"}</h2>
          </div>
          <div className="grid gap-3">
            <input className="field" name="companyName" placeholder="Company" aria-label="Company" defaultValue={editingCustomer?.companyName} />
            <div className="grid gap-3 sm:grid-cols-2">
              <input className="field" name="firstName" placeholder="First name" aria-label="First name" defaultValue={editingCustomer?.firstName} required />
              <input className="field" name="lastName" placeholder="Last name" aria-label="Last name" defaultValue={editingCustomer?.lastName} required />
            </div>
            <input className="field" name="email" type="email" placeholder="Email" aria-label="Email" defaultValue={editingCustomer?.email} />
            <select className="field" name="status" defaultValue={editingCustomer?.status ?? "PROSPECT"} aria-label="Customer status">
              <option>PROSPECT</option>
              <option>ACTIVE</option>
              <option>INACTIVE</option>
            </select>
            <MutationError error={createCustomer.error} />
            <button className="btn-primary" disabled={createCustomer.isPending || updateCustomer.isPending}>{editingCustomer ? "Update customer" : "Create customer"}</button>
            {editingCustomer ? <button className="btn-secondary" type="button" onClick={() => setEditingCustomer(null)}>Cancel edit</button> : null}
          </div>
        </form> : null}
      </section>

      <section className="panel p-5">
        <h2 className="text-base font-semibold text-slate-950">Pipeline</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {leads.data?.items.length ? leads.data.items.map((lead) => (
            <article key={lead.id} className="rounded-md border border-slate-200 p-4">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-sm font-semibold text-slate-950">{lead.title}</h3>
                <div className="flex items-center gap-2"><StatusBadge value={lead.status} />{canWrite ? <button className="icon-button text-rose-700" type="button" aria-label={`Delete ${lead.title}`} onClick={() => setDeletingLead(lead)}><Trash2 size={15} /></button> : null}</div>
              </div>
              <p className="mt-3 text-xl font-semibold text-slate-950">{formatMoney(lead.value, user?.organization.currency)}</p>
              <p className="mt-1 text-xs text-slate-500">{lead.probability}% probability - {formatDate(lead.nextFollowUpAt)}</p>
            </article>
          )) : <EmptyState title="No pipeline items" description="Qualified leads will appear here." />}
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        {canWrite ? <form className="panel p-5" onSubmit={onCreateLead}>
          <h2 className="text-base font-semibold text-slate-950">Add Lead</h2>
          <div className="mt-4 grid gap-3">
            <input className="field" name="title" placeholder="Opportunity title" aria-label="Lead title" required />
            <select className="field" name="customerId" defaultValue="" aria-label="Lead customer"><option value="">No customer</option>{customers.data?.items.map((customer) => <option key={customer.id} value={customer.id}>{customer.companyName ?? `${customer.firstName} ${customer.lastName}`}</option>)}</select>
            <div className="grid grid-cols-2 gap-3"><input className="field" name="value" type="number" min="0" step="0.01" placeholder="Value" aria-label="Lead value" required /><input className="field" name="probability" type="number" min="0" max="100" defaultValue="10" aria-label="Probability" /></div>
            <select className="field" name="status" defaultValue="NEW" aria-label="Lead status"><option>NEW</option><option>CONTACTED</option><option>QUALIFIED</option><option>PROPOSAL</option><option>WON</option><option>LOST</option></select>
            <input className="field" name="nextFollowUpAt" type="datetime-local" aria-label="Next follow-up" />
            <button className="btn-primary" disabled={createLead.isPending}>Add lead</button>
          </div>
        </form> : null}
        <div className="panel p-5">
          <div className="mb-4 flex items-center gap-2">
            <Clock3 size={18} className="text-blue-600" />
            <h2 className="text-base font-semibold text-slate-950">Follow-up Queue</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {tasks.data?.length ? tasks.data.slice(0, 8).map((task) => (
              <div key={task.id} className="grid gap-2 py-3 text-sm md:grid-cols-[1fr_auto_auto]">
                <div>
                  <p className="font-medium text-slate-950">{task.title}</p>
                  <p className="text-xs text-slate-500">{task.customer ? task.customer.companyName ?? `${task.customer.firstName} ${task.customer.lastName}` : "General CRM task"}</p>
                </div>
                <span className="text-slate-500">{formatDate(task.dueAt)}</span>
                <StatusBadge value={task.status} />
              </div>
            )) : <EmptyState title="No follow-ups" description="Create reminders for calls, meetings, and lead nurturing." />}
          </div>
        </div>

        {canWrite ? <form className="panel p-5" onSubmit={onCreateTask}>
          <h2 className="text-base font-semibold text-slate-950">Schedule Follow-up</h2>
          <div className="mt-4 grid gap-3">
            <input className="field" name="title" placeholder="Task title" aria-label="Task title" required />
            <select className="field" name="type" defaultValue="follow_up" aria-label="Task type">
              <option value="follow_up">Follow-up</option>
              <option value="call">Call</option>
              <option value="meeting">Meeting</option>
              <option value="email">Email</option>
            </select>
            <select className="field" name="customerId" defaultValue="" aria-label="Customer">
              <option value="">No customer</option>
              {customers.data?.items.map((customer) => <option key={customer.id} value={customer.id}>{customer.companyName ?? `${customer.firstName} ${customer.lastName}`}</option>)}
            </select>
            <input className="field" name="dueAt" type="datetime-local" aria-label="Due date" />
            <MutationError error={createTask.error} />
            <button className="btn-primary" disabled={createTask.isPending}>Save follow-up</button>
          </div>
        </form> : null}
      </section>
      <ConfirmDialog open={Boolean(deletingCustomer)} title="Delete customer?" description={`${deletingCustomer?.companyName ?? `${deletingCustomer?.firstName ?? ""} ${deletingCustomer?.lastName ?? ""}`} and its removable CRM records will be deleted.`} confirmLabel="Delete customer" pending={deleteCustomer.isPending} onCancel={() => setDeletingCustomer(null)} onConfirm={() => deletingCustomer && deleteCustomer.mutate(deletingCustomer.id)} />
      <ConfirmDialog open={Boolean(deletingLead)} title="Delete lead?" description={`${deletingLead?.title ?? "This lead"} will be permanently removed from the pipeline.`} confirmLabel="Delete lead" pending={deleteLead.isPending} onCancel={() => setDeletingLead(null)} onConfirm={() => deletingLead && deleteLead.mutate(deletingLead.id)} />
    </div>
  );
}
