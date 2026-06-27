import { FormEvent, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pause, Play, Plus, Trash2, Workflow } from "lucide-react";
import { apiRequest } from "../lib/api";
import { formToJson } from "../lib/form";
import { formatDate } from "../lib/format";
import { useAuth } from "../state/auth";
import { SectionHeader } from "../components/SectionHeader";
import { StatusBadge } from "../components/StatusBadge";
import { EmptyState, ErrorPanel, LoadingPanel, MutationError } from "../components/AsyncState";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useToast } from "../components/ToastProvider";

type WorkflowAutomation = { id: string; name: string; trigger: string; status: string; isActive: boolean; lastRunAt?: string };

export function WorkflowsPage() {
  const { accessToken, hasPermission } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const canWrite = hasPermission("workflows:write");
  const [deleting, setDeleting] = useState<WorkflowAutomation | null>(null);
  const workflows = useQuery({
    queryKey: ["workflows"],
    queryFn: async () => (await apiRequest<WorkflowAutomation[]>("/workflows", { token: accessToken })).data
  });
  const createWorkflow = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest("/workflows", { method: "POST", token: accessToken, body }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["workflows"] }); toast.success("Workflow created."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const runWorkflow = useMutation({
    mutationFn: async (id: string) => apiRequest(`/workflows/${id}/run`, { method: "POST", token: accessToken }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["workflows"] }); toast.success("Workflow completed."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const updateWorkflow = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: Record<string, unknown> }) => apiRequest(`/workflows/${id}`, { method: "PATCH", token: accessToken, body }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["workflows"] }); toast.success("Workflow updated."); },
    onError: (error: Error) => toast.error(error.message)
  });
  const deleteWorkflow = useMutation({
    mutationFn: async (id: string) => apiRequest(`/workflows/${id}`, { method: "DELETE", token: accessToken }),
    onSuccess: () => { setDeleting(null); queryClient.invalidateQueries({ queryKey: ["workflows"] }); toast.success("Workflow deleted."); },
    onError: (error: Error) => toast.error(error.message)
  });

  function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = formToJson(event.currentTarget);
    createWorkflow.mutate({
      name: form.name,
      trigger: form.trigger,
      config: {
        channel: form.channel,
        threshold: form.threshold
      }
    });
    event.currentTarget.reset();
  }

  if (workflows.isLoading) return <LoadingPanel label="Loading workflows" />;
  if (workflows.isError) return <ErrorPanel error={workflows.error} title="Workflows could not load" />;

  return (
    <div className="space-y-6">
      <SectionHeader title="Workflows" description="Automation records for follow-ups, inventory thresholds, finance reviews, and notifications." />

      <section className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="panel p-5">
          <div className="mb-4 flex items-center gap-2">
            <Workflow size={18} className="text-blue-600" />
            <h2 className="text-base font-semibold text-slate-950">Automations</h2>
          </div>
          <div className="space-y-3">
            {workflows.data?.length ? workflows.data.map((workflow) => (
              <div key={workflow.id} className="flex flex-col gap-3 rounded-md border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-slate-950">{workflow.name}</p>
                  <p className="text-xs text-slate-500">{workflow.trigger} - Last run {formatDate(workflow.lastRunAt)}</p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge value={workflow.status} />
                  {canWrite ? <button className="icon-button" aria-label={workflow.isActive ? `Pause ${workflow.name}` : `Activate ${workflow.name}`} type="button" disabled={updateWorkflow.isPending} onClick={() => updateWorkflow.mutate({ id: workflow.id, body: { isActive: !workflow.isActive } })}>
                    {workflow.isActive ? <Pause size={16} /> : <Play size={16} />}
                  </button> : null}
                  {canWrite ? <button className="icon-button" aria-label={`Run ${workflow.name}`} type="button" disabled={runWorkflow.isPending || !workflow.isActive} onClick={() => runWorkflow.mutate(workflow.id)}>
                    <Play size={16} />
                  </button> : null}
                  {canWrite ? <button className="icon-button text-rose-700" aria-label={`Delete ${workflow.name}`} type="button" onClick={() => setDeleting(workflow)}><Trash2 size={16} /></button> : null}
                </div>
              </div>
            )) : <EmptyState title="No workflows configured" description="Create an automation to start workflow tracking." />}
            <MutationError error={runWorkflow.error} />
          </div>
        </div>

        {canWrite ? <form className="panel p-5" onSubmit={onCreate}>
          <div className="mb-4 flex items-center gap-2">
            <Plus size={18} className="text-blue-600" />
            <h2 className="text-base font-semibold text-slate-950">New Automation</h2>
          </div>
          <div className="grid gap-3">
            <input className="field" name="name" placeholder="Name" aria-label="Automation name" required />
            <select className="field" name="trigger" defaultValue="inventory.low_stock" aria-label="Automation trigger">
              <option value="inventory.low_stock">inventory.low_stock</option>
              <option value="crm.followup_due">crm.followup_due</option>
              <option value="invoice.overdue">invoice.overdue</option>
              <option value="ai.anomaly_detected">ai.anomaly_detected</option>
            </select>
            <select className="field" name="channel" defaultValue="notification" aria-label="Automation channel">
              <option value="notification">notification</option>
              <option value="email">email</option>
              <option value="task">task</option>
            </select>
            <input className="field" name="threshold" placeholder="Threshold" aria-label="Automation threshold" defaultValue="5" />
            <MutationError error={createWorkflow.error} />
            <button className="btn-primary" disabled={createWorkflow.isPending}>Create automation</button>
          </div>
        </form> : null}
      </section>
      <ConfirmDialog open={Boolean(deleting)} title="Delete workflow?" description={`${deleting?.name ?? "This workflow"} and its configuration will be permanently deleted.`} confirmLabel="Delete workflow" pending={deleteWorkflow.isPending} onCancel={() => setDeleting(null)} onConfirm={() => deleting && deleteWorkflow.mutate(deleting.id)} />
    </div>
  );
}
