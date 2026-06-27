import { FormEvent, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Landmark, Pencil, Plus, Scale, Trash2 } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { apiRequest } from "../lib/api";
import { formToJson } from "../lib/form";
import { formatMoney } from "../lib/format";
import { useAuth } from "../state/auth";
import { SectionHeader } from "../components/SectionHeader";
import { StatCard } from "../components/StatCard";
import { EmptyState, ErrorPanel, LoadingPanel, MutationError } from "../components/AsyncState";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useToast } from "../components/ToastProvider";

type Summary = {
  revenue: number;
  expenses: number;
  grossProfit: number;
  invoiced: number;
  collected: number;
  accountsReceivable: number;
  expenseBreakdown: Array<{ category: string; amount: number }>;
};
type Expense = { id: string; vendor?: string; category: string; amount: string; taxAmount: string; description: string; expenseDate: string };
type Account = { id: string; code: string; name: string; type: string; isActive: boolean };
type TrialBalance = { rows: Array<{ accountId: string; code: string; name: string; type: string; debit: number; credit: number; balance: number }>; totalDebit: number; totalCredit: number };

const colors = ["#2563eb", "#10b981", "#f59e0b", "#ef4444", "#7c3aed", "#0f172a", "#14b8a6"];

export function AccountingPage() {
  const { accessToken, user, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canWrite = hasPermission("accounting:write");
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [deletingExpense, setDeletingExpense] = useState<Expense | null>(null);
  const summary = useQuery({
    queryKey: ["accounting", "summary"],
    queryFn: async () => (await apiRequest<Summary>("/accounting/summary", { token: accessToken })).data
  });
  const expenses = useQuery({
    queryKey: ["accounting", "expenses"],
    queryFn: async () => (await apiRequest<Expense[]>("/accounting/expenses", { token: accessToken })).data
  });
  const accounts = useQuery({
    queryKey: ["accounting", "accounts"],
    queryFn: async () => (await apiRequest<Account[]>("/accounting/accounts", { token: accessToken })).data
  });
  const trialBalance = useQuery({
    queryKey: ["accounting", "trial-balance"],
    queryFn: async () => (await apiRequest<TrialBalance>("/accounting/trial-balance", { token: accessToken })).data
  });
  const createExpense = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest("/accounting/expenses", { method: "POST", token: accessToken, body }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["accounting"] }); toast.success("Expense recorded."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const updateExpense = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: Record<string, unknown> }) => apiRequest(`/accounting/expenses/${id}`, { method: "PATCH", token: accessToken, body }),
    onSuccess: () => { setEditingExpense(null); queryClient.invalidateQueries({ queryKey: ["accounting"] }); toast.success("Expense updated."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const deleteExpense = useMutation({
    mutationFn: async (id: string) => apiRequest(`/accounting/expenses/${id}`, { method: "DELETE", token: accessToken }),
    onSuccess: () => { setDeletingExpense(null); queryClient.invalidateQueries({ queryKey: ["accounting"] }); toast.success("Expense deleted."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const createAccount = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest<Account>("/accounting/accounts", { method: "POST", token: accessToken, body }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["accounting"] }); toast.success("Account created."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const createJournalEntry = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest("/accounting/journal-entries", { method: "POST", token: accessToken, body }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["accounting"] }); toast.success("Journal entry posted."); },
    onError: (error: Error) => toast.error(error.message)
  });

  function onCreateExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = formToJson(event.currentTarget);
    if (editingExpense) updateExpense.mutate({ id: editingExpense.id, body });
    else { createExpense.mutate(body); event.currentTarget.reset(); }
  }

  function onCreateAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createAccount.mutate(formToJson(event.currentTarget));
    event.currentTarget.reset();
  }

  function onCreateJournalEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = formToJson(event.currentTarget);
    createJournalEntry.mutate({ entryDate: form.entryDate, memo: form.memo, status: "POSTED", lines: [{ accountId: form.debitAccountId, description: form.memo, debit: form.amount, credit: 0 }, { accountId: form.creditAccountId, description: form.memo, debit: 0, credit: form.amount }] });
    event.currentTarget.reset();
  }

  if (summary.isLoading || expenses.isLoading || accounts.isLoading || trialBalance.isLoading) return <LoadingPanel label="Loading accounting" />;
  if (summary.isError) return <ErrorPanel error={summary.error} title="Financial summary could not load" />;
  if (expenses.isError) return <ErrorPanel error={expenses.error} title="Expenses could not load" />;
  if (accounts.isError) return <ErrorPanel error={accounts.error} title="Accounts could not load" />;
  if (trialBalance.isError) return <ErrorPanel error={trialBalance.error} title="Trial balance could not load" />;

  return (
    <div className="space-y-6">
      <SectionHeader title="Accounting" description="Revenue, expenses, transaction records, profit/loss, and financial summaries." />
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Revenue" value={formatMoney(summary.data?.revenue, user?.organization.currency)} tone="emerald" icon={Landmark} />
        <StatCard label="Expenses" value={formatMoney(summary.data?.expenses, user?.organization.currency)} tone="amber" icon={Landmark} />
        <StatCard label="Profit/Loss" value={formatMoney(summary.data?.grossProfit, user?.organization.currency)} tone={(summary.data?.grossProfit ?? 0) >= 0 ? "blue" : "rose"} icon={Landmark} />
        <StatCard label="Receivable" value={formatMoney(summary.data?.accountsReceivable, user?.organization.currency)} tone="slate" icon={Landmark} />
      </section>

      <section className="grid gap-4 lg:grid-cols-[0.8fr_1.2fr]">
        <div className="panel p-5">
          <h2 className="text-base font-semibold text-slate-950">Expense Mix</h2>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={summary.data?.expenseBreakdown ?? []} dataKey="amount" nameKey="category" innerRadius={55} outerRadius={92} paddingAngle={3}>
                  {(summary.data?.expenseBreakdown ?? []).map((item, index) => <Cell key={item.category} fill={colors[index % colors.length]} />)}
                </Pie>
                <Tooltip formatter={(value) => formatMoney(Number(value), user?.organization.currency)} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {canWrite ? <form key={editingExpense?.id ?? "new"} className="panel p-5" onSubmit={onCreateExpense}>
          <div className="mb-4 flex items-center gap-2">
            <Plus size={18} className="text-blue-600" />
            <h2 className="text-base font-semibold text-slate-950">{editingExpense ? "Edit Expense" : "Record Expense"}</h2>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <select className="field" name="category" defaultValue={editingExpense?.category ?? "OPERATIONS"} aria-label="Expense category">
              <option>OPERATIONS</option>
              <option>PAYROLL</option>
              <option>RENT</option>
              <option>UTILITIES</option>
              <option>SOFTWARE</option>
              <option>MARKETING</option>
              <option>TAX</option>
              <option>OTHER</option>
            </select>
            <input className="field" name="vendor" placeholder="Vendor" aria-label="Vendor" defaultValue={editingExpense?.vendor} />
            <input className="field" name="amount" type="number" min="0.01" step="0.01" placeholder="Amount" aria-label="Expense amount" defaultValue={editingExpense?.amount} required />
            <input className="field" name="taxAmount" type="number" min="0" step="0.01" placeholder="Tax amount" aria-label="Tax amount" defaultValue={editingExpense?.taxAmount ?? "0"} />
            <input className="field md:col-span-2" name="description" placeholder="Description" aria-label="Expense description" defaultValue={editingExpense?.description} required />
            <input className="field md:col-span-2" name="expenseDate" type="date" aria-label="Expense date" defaultValue={editingExpense?.expenseDate?.slice(0, 10)} />
            <MutationError error={createExpense.error} />
            <button className="btn-primary md:col-span-2" disabled={createExpense.isPending || updateExpense.isPending}>{editingExpense ? "Update expense" : "Save expense"}</button>{editingExpense ? <button className="btn-secondary md:col-span-2" type="button" onClick={() => setEditingExpense(null)}>Cancel edit</button> : null}
          </div>
        </form> : null}
      </section>

      <section className="panel p-5">
        <h2 className="text-base font-semibold text-slate-950">Recent Expenses</h2>
        <div className="mt-4 divide-y divide-slate-100">
          {expenses.data?.length ? expenses.data.slice(0, 8).map((expense) => (
            <div key={expense.id} className="grid gap-2 py-3 text-sm sm:grid-cols-[1fr_auto_auto_auto]">
              <span className="font-medium text-slate-950">{expense.description}</span>
              <span className="text-slate-500">{expense.category}</span>
              <span className="font-semibold text-slate-950">{formatMoney(expense.amount, user?.organization.currency)}</span>
              {canWrite ? <div className="flex gap-2"><button className="icon-button" type="button" aria-label={`Edit ${expense.description}`} onClick={() => setEditingExpense(expense)}><Pencil size={15} /></button><button className="icon-button text-rose-700" type="button" aria-label={`Delete ${expense.description}`} onClick={() => setDeletingExpense(expense)}><Trash2 size={15} /></button></div> : null}
            </div>
          )) : <EmptyState title="No expenses recorded" description="Expenses will appear here after they are saved." />}
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="panel p-5">
          <div className="mb-4 flex items-center gap-2">
            <Scale size={18} className="text-blue-600" />
            <h2 className="text-base font-semibold text-slate-950">Trial Balance</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-3 pr-3">Account</th>
                  <th className="py-3 pr-3">Type</th>
                  <th className="py-3 pr-3 text-right">Debit</th>
                  <th className="py-3 pr-3 text-right">Credit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {trialBalance.data?.rows.slice(0, 10).map((row) => (
                  <tr key={row.accountId}>
                    <td className="py-3 pr-3"><span className="font-mono text-xs text-slate-500">{row.code}</span> <span className="font-medium text-slate-950">{row.name}</span></td>
                    <td className="py-3 pr-3 text-slate-500">{row.type}</td>
                    <td className="py-3 pr-3 text-right font-semibold text-slate-950">{formatMoney(row.debit, user?.organization.currency)}</td>
                    <td className="py-3 pr-3 text-right font-semibold text-slate-950">{formatMoney(row.credit, user?.organization.currency)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-slate-200 text-sm font-semibold text-slate-950">
                <tr>
                  <td className="py-3 pr-3" colSpan={2}>Totals</td>
                  <td className="py-3 pr-3 text-right">{formatMoney(trialBalance.data?.totalDebit, user?.organization.currency)}</td>
                  <td className="py-3 pr-3 text-right">{formatMoney(trialBalance.data?.totalCredit, user?.organization.currency)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          {!trialBalance.data?.rows.length ? <EmptyState title="No posted journal entries" description="Create accounts and post journal entries to populate the trial balance." /> : null}
        </div>

        {canWrite ? <form className="panel p-5" onSubmit={onCreateAccount}>
          <h2 className="text-base font-semibold text-slate-950">Create Account</h2>
          <div className="mt-4 grid gap-3">
            <input className="field" name="code" placeholder="Code" aria-label="Account code" required />
            <input className="field" name="name" placeholder="Account name" aria-label="Account name" required />
            <select className="field" name="type" defaultValue="ASSET" aria-label="Account type">
              <option>ASSET</option>
              <option>LIABILITY</option>
              <option>EQUITY</option>
              <option>REVENUE</option>
              <option>EXPENSE</option>
            </select>
            <select className="field" name="parentId" defaultValue="" aria-label="Parent account">
              <option value="">No parent</option>
              {accounts.data?.map((account) => <option key={account.id} value={account.id}>{account.code} - {account.name}</option>)}
            </select>
            <MutationError error={createAccount.error} />
            <button className="btn-primary" disabled={createAccount.isPending}>Save account</button>
          </div>
        </form> : null}
      </section>
      {canWrite ? <form className="panel p-5" onSubmit={onCreateJournalEntry}><h2 className="text-base font-semibold text-slate-950">Post Journal Entry</h2><div className="mt-4 grid gap-3 md:grid-cols-4"><input className="field" name="entryDate" type="date" aria-label="Journal entry date" required /><select className="field" name="debitAccountId" aria-label="Debit account" required><option value="">Debit account</option>{accounts.data?.map((account) => <option key={account.id} value={account.id}>{account.code} - {account.name}</option>)}</select><select className="field" name="creditAccountId" aria-label="Credit account" required><option value="">Credit account</option>{accounts.data?.map((account) => <option key={account.id} value={account.id}>{account.code} - {account.name}</option>)}</select><input className="field" name="amount" type="number" min="0.01" step="0.01" placeholder="Amount" aria-label="Journal amount" required /><input className="field md:col-span-3" name="memo" placeholder="Memo" aria-label="Journal memo" required /><button className="btn-primary" disabled={createJournalEntry.isPending}>Post entry</button></div><MutationError error={createJournalEntry.error} /></form> : null}
      <ConfirmDialog open={Boolean(deletingExpense)} title="Delete expense?" description={`${deletingExpense?.description ?? "This expense"} and its linked financial transaction will be removed.`} confirmLabel="Delete expense" pending={deleteExpense.isPending} onCancel={() => setDeletingExpense(null)} onConfirm={() => deletingExpense && deleteExpense.mutate(deletingExpense.id)} />
    </div>
  );
}
