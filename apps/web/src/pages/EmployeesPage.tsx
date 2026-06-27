import { FormEvent, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, CalendarCheck2, Pencil, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import { apiRequest } from "../lib/api";
import { formToJson } from "../lib/form";
import { formatDate, formatMoney } from "../lib/format";
import { useAuth } from "../state/auth";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useToast } from "../components/ToastProvider";
import { SectionHeader } from "../components/SectionHeader";
import { StatusBadge } from "../components/StatusBadge";
import { EmptyState, ErrorPanel, LoadingPanel, MutationError } from "../components/AsyncState";

type Page<T> = { items: T[]; total: number };
type Employee = { id: string; employeeNumber: string; firstName: string; lastName: string; email: string; title: string; department: string; status: string; salary: string; hireDate: string; performanceReviews: Array<{ score: number }> };
type Role = { id: string; name: string; permissions: string[]; _count: { assignments: number } };
type PayrollRun = { id: string; status: string; periodStart: string; periodEnd: string; totalGross: string; totalNet: string; lines: unknown[] };

export function EmployeesPage() {
  const { accessToken, user, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canWrite = hasPermission("employees:write");
  const canPayroll = hasPermission("employees:payroll");
  const [editing, setEditing] = useState<Employee | null>(null);
  const [deleting, setDeleting] = useState<Employee | null>(null);
  const [payrollOpen, setPayrollOpen] = useState(false);
  const [payrollInput, setPayrollInput] = useState(() => {
    const now = new Date();
    return {
      periodStart: new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10),
      periodEnd: new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10),
      deductionRate: "0.12"
    };
  });

  const employees = useQuery({ queryKey: ["employees"], queryFn: async () => (await apiRequest<Page<Employee>>("/employees?pageSize=100", { token: accessToken })).data });
  const roles = useQuery({ queryKey: ["employees", "roles"], queryFn: async () => (await apiRequest<Role[]>("/employees/access/roles", { token: accessToken })).data });
  const payrollRuns = useQuery({ queryKey: ["employees", "payroll-runs"], enabled: canPayroll, queryFn: async () => (await apiRequest<PayrollRun[]>("/employees/payroll-runs", { token: accessToken })).data });
  const refresh = () => { void queryClient.invalidateQueries({ queryKey: ["employees"] }); void queryClient.invalidateQueries({ queryKey: ["dashboard"] }); };
  const createEmployee = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest("/employees", { method: "POST", token: accessToken, body }),
    onSuccess: () => { refresh(); toast.success("Employee created."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const updateEmployee = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: Record<string, unknown> }) => apiRequest(`/employees/${id}`, { method: "PATCH", token: accessToken, body }),
    onSuccess: () => { setEditing(null); refresh(); toast.success("Employee updated."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const deleteEmployee = useMutation({
    mutationFn: async (id: string) => apiRequest(`/employees/${id}`, { method: "DELETE", token: accessToken }),
    onSuccess: () => { setDeleting(null); refresh(); toast.success("Employee removed or archived."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const payroll = useMutation({
    mutationFn: async () => apiRequest<PayrollRun>("/employees/payroll-runs", { method: "POST", token: accessToken, body: payrollInput }),
    onSuccess: (result) => { setPayrollOpen(false); refresh(); toast.success(`Payroll completed: ${formatMoney(result.data.totalNet, user?.organization.currency)} net.`); },
    onError: (error: Error) => toast.error(error.message)
  });
  const attendance = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest("/employees/attendance", { method: "POST", token: accessToken, body }),
    onSuccess: () => toast.success("Attendance recorded."),
    onError: (error: Error) => toast.error(error.message)
  });
  const review = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest("/employees/performance-reviews", { method: "POST", token: accessToken, body }),
    onSuccess: () => { refresh(); toast.success("Performance review saved."); },
    onError: (error: Error) => toast.error(error.message)
  });

  function submitEmployee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = formToJson(event.currentTarget);
    if (editing) updateEmployee.mutate({ id: editing.id, body });
    else createEmployee.mutate(body);
    if (!editing) event.currentTarget.reset();
  }

  function submitAttendance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    attendance.mutate(formToJson(event.currentTarget));
    event.currentTarget.reset();
  }

  function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    review.mutate(formToJson(event.currentTarget));
    event.currentTarget.reset();
  }

  if (employees.isLoading || roles.isLoading || (canPayroll && payrollRuns.isLoading)) return <LoadingPanel label="Loading employees" />;
  if (employees.isError || roles.isError || payrollRuns.isError) return <ErrorPanel error={employees.error ?? roles.error ?? payrollRuns.error} title="Employees could not load" />;

  return (
    <div className="space-y-6">
      <SectionHeader title="Employees" description="Profiles, attendance, performance reviews, payroll, and role visibility." action={canPayroll ? <button className="btn-secondary" type="button" onClick={() => setPayrollOpen(true)}><CalendarCheck2 size={16} />Run payroll</button> : undefined} />

      <section className="panel p-5">
        <div className="mb-4 flex items-center gap-2"><BadgeCheck size={18} className="text-blue-600" /><h2 className="text-base font-semibold text-slate-950">Employee Directory</h2></div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500"><tr><th className="py-3 pr-3">Employee</th><th className="py-3 pr-3">Department</th><th className="py-3 pr-3">Status</th><th className="py-3 pr-3 text-right">Salary</th><th className="py-3 pr-3 text-right">Score</th>{canWrite ? <th className="py-3 text-right">Actions</th> : null}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {employees.data?.items.map((employee) => (
                <tr key={employee.id}>
                  <td className="py-3 pr-3"><p className="font-medium text-slate-950">{employee.firstName} {employee.lastName}</p><p className="text-xs text-slate-500">{employee.title} - {employee.employeeNumber}</p></td>
                  <td className="py-3 pr-3 text-slate-500">{employee.department}</td><td className="py-3 pr-3"><StatusBadge value={employee.status} /></td>
                  <td className="py-3 pr-3 text-right font-semibold">{formatMoney(employee.salary, user?.organization.currency)}</td><td className="py-3 pr-3 text-right font-semibold">{employee.performanceReviews[0]?.score ?? "Not reviewed"}</td>
                  {canWrite ? <td className="py-3"><div className="flex justify-end gap-2"><button className="icon-button" aria-label={`Edit ${employee.firstName} ${employee.lastName}`} onClick={() => setEditing(employee)}><Pencil size={15} /></button><button className="icon-button text-rose-700" aria-label={`Delete ${employee.firstName} ${employee.lastName}`} onClick={() => setDeleting(employee)}><Trash2 size={15} /></button></div></td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!employees.data?.items.length ? <EmptyState title="No employees found" description="Add employees to build the team directory." /> : null}
      </section>

      {canWrite ? (
        <section className="grid gap-4 xl:grid-cols-3">
          <form key={editing?.id ?? "new"} className="panel p-5" onSubmit={submitEmployee}>
            <div className="mb-4 flex items-center gap-2"><UserPlus size={18} className="text-blue-600" /><h2 className="font-semibold">{editing ? "Edit Employee" : "Add Employee"}</h2></div>
            <div className="grid gap-3">
              <input className="field" name="employeeNumber" placeholder="Employee number" aria-label="Employee number" defaultValue={editing?.employeeNumber} required />
              <div className="grid gap-3 sm:grid-cols-2"><input className="field" name="firstName" placeholder="First name" aria-label="First name" defaultValue={editing?.firstName} required /><input className="field" name="lastName" placeholder="Last name" aria-label="Last name" defaultValue={editing?.lastName} required /></div>
              <input className="field" name="email" type="email" placeholder="Email" aria-label="Email" defaultValue={editing?.email} required />
              <div className="grid gap-3 sm:grid-cols-2"><input className="field" name="title" placeholder="Title" aria-label="Title" defaultValue={editing?.title} required /><input className="field" name="department" placeholder="Department" aria-label="Department" defaultValue={editing?.department} required /></div>
              <div className="grid gap-3 sm:grid-cols-2"><input className="field" name="hireDate" type="date" aria-label="Hire date" defaultValue={editing?.hireDate?.slice(0, 10)} required /><input className="field" name="salary" type="number" min="0" step="0.01" placeholder="Salary" aria-label="Salary" defaultValue={editing?.salary} required /></div>
              <button className="btn-primary" disabled={createEmployee.isPending || updateEmployee.isPending}>{editing ? "Update employee" : "Save employee"}</button>{editing ? <button className="btn-secondary" type="button" onClick={() => setEditing(null)}>Cancel edit</button> : null}
            </div>
          </form>
          <form className="panel p-5" onSubmit={submitAttendance}>
            <h2 className="font-semibold">Record Attendance</h2>
            <div className="mt-4 grid gap-3"><select className="field" name="employeeId" aria-label="Attendance employee" required><option value="">Employee</option>{employees.data?.items.map((item) => <option key={item.id} value={item.id}>{item.firstName} {item.lastName}</option>)}</select><input className="field" name="date" type="date" aria-label="Attendance date" required /><select className="field" name="status" aria-label="Attendance status"><option>PRESENT</option><option>ABSENT</option><option>LATE</option><option>REMOTE</option></select><input className="field" name="notes" placeholder="Notes" aria-label="Attendance notes" /><button className="btn-primary" disabled={attendance.isPending}>Save attendance</button></div>
          </form>
          <form className="panel p-5" onSubmit={submitReview}>
            <h2 className="font-semibold">Performance Review</h2>
            <div className="mt-4 grid gap-3"><select className="field" name="employeeId" aria-label="Review employee" required><option value="">Employee</option>{employees.data?.items.map((item) => <option key={item.id} value={item.id}>{item.firstName} {item.lastName}</option>)}</select><input className="field" name="score" type="number" min="0" max="100" placeholder="Score" aria-label="Review score" required /><div className="grid grid-cols-2 gap-3"><input className="field" name="periodStart" type="date" aria-label="Review period start" required /><input className="field" name="periodEnd" type="date" aria-label="Review period end" required /></div><input className="field" name="notes" placeholder="Notes" aria-label="Review notes" /><button className="btn-primary" disabled={review.isPending}>Save review</button></div>
          </form>
        </section>
      ) : null}

      {canPayroll ? <section className="panel p-5"><h2 className="font-semibold">Payroll Runs</h2><div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{payrollRuns.data?.map((run) => <article key={run.id} className="rounded-md border border-slate-200 p-4"><div className="flex justify-between"><StatusBadge value={run.status} /><span className="text-xs text-slate-500">{run.lines.length} employees</span></div><p className="mt-3 text-sm text-slate-500">{formatDate(run.periodStart)} - {formatDate(run.periodEnd)}</p><p className="mt-2 text-lg font-semibold">{formatMoney(run.totalNet, user?.organization.currency)} net</p></article>)}</div>{!payrollRuns.data?.length ? <EmptyState title="No payroll runs" description="Review a period and run payroll when ready." /> : null}</section> : null}

      <section className="grid gap-4 md:grid-cols-3">{roles.data?.map((role) => <article key={role.id} className="panel p-4"><div className="flex items-center justify-between"><div className="flex gap-2"><ShieldCheck size={18} className="text-emerald-600" /><h3 className="font-semibold">{role.name}</h3></div><span>{role._count.assignments}</span></div><p className="mt-3 text-xs text-slate-500">{role.permissions.slice(0, 5).join(", ")}</p></article>)}</section>

      <ConfirmDialog open={Boolean(deleting)} title="Remove employee?" description={`${deleting?.firstName ?? ""} ${deleting?.lastName ?? ""} will be deleted when possible, or archived when history must be preserved.`} confirmLabel="Remove employee" pending={deleteEmployee.isPending} onCancel={() => setDeleting(null)} onConfirm={() => deleting && deleteEmployee.mutate(deleting.id)} />
      <ConfirmDialog open={payrollOpen} title="Confirm payroll run" description="Review the pay period and deduction rate. Payroll cannot be run twice for the same period." confirmLabel="Run payroll" tone="primary" pending={payroll.isPending} onCancel={() => setPayrollOpen(false)} onConfirm={() => payroll.mutate()}>
        <div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Period start<input className="field mt-1" type="date" value={payrollInput.periodStart} onChange={(event) => setPayrollInput({ ...payrollInput, periodStart: event.target.value })} /></label><label className="text-sm">Period end<input className="field mt-1" type="date" value={payrollInput.periodEnd} onChange={(event) => setPayrollInput({ ...payrollInput, periodEnd: event.target.value })} /></label><label className="text-sm sm:col-span-2">Deduction rate<input className="field mt-1" type="number" min="0" max="0.8" step="0.01" value={payrollInput.deductionRate} onChange={(event) => setPayrollInput({ ...payrollInput, deductionRate: event.target.value })} /></label></div>
      </ConfirmDialog>
      <MutationError error={payroll.error ?? deleteEmployee.error} />
    </div>
  );
}
