import { FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, ShieldCheck, Sparkles } from "lucide-react";
import { apiRequest } from "../lib/api";
import { formToJson } from "../lib/form";
import { formatDate, formatMoney } from "../lib/format";
import { useAuth } from "../state/auth";
import { SectionHeader } from "../components/SectionHeader";
import { StatusBadge } from "../components/StatusBadge";
import { EmptyState, ErrorPanel, LoadingPanel, MutationError } from "../components/AsyncState";

type Insight = { id?: string; type: string; title: string; summary: string; confidence: number | string; createdAt?: string };
type GovernanceOverview = {
  policy: { monthlyBudget: string; monthlyTokenQuota: number; requireApprovalForBulk: boolean; requireApprovalForHighImpact: boolean; alertEmail?: string };
  monthUsage: { requestCount: number; totalTokens: number; estimatedCost: number };
  promptAudits: Array<{ id: string; feature: string; model: string; outputSummary?: string; estimatedCost: string; createdAt: string }>;
  approvals: Array<{ id: string; action: string; riskLevel: string; status: string; createdAt: string }>;
};

export function AiInsightsPage() {
  const { accessToken, user } = useAuth();
  const queryClient = useQueryClient();
  const canGovernAi = Boolean(user?.roles.some((role) => ["ADMIN", "MANAGER"].includes(role)));
  const insights = useQuery({
    queryKey: ["ai", "insights"],
    queryFn: async () => (await apiRequest<Insight[]>("/ai/insights", { token: accessToken })).data
  });
  const history = useQuery({
    queryKey: ["ai", "history"],
    queryFn: async () => (await apiRequest<Insight[]>("/ai/insights/history", { token: accessToken })).data
  });
  const governance = useQuery({
    queryKey: ["ai", "governance"],
    queryFn: async () => (await apiRequest<GovernanceOverview>("/ai/governance", { token: accessToken })).data,
    enabled: canGovernAi
  });
  const generate = useMutation({
    mutationFn: async () => apiRequest<Insight[]>("/ai/insights/generate", { method: "POST", token: accessToken }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ai"] })
  });
  const updatePolicy = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest("/ai/governance", { method: "PATCH", token: accessToken, body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ai", "governance"] })
  });
  const createApproval = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest("/ai/approvals", { method: "POST", token: accessToken, body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ai", "governance"] })
  });

  function onUpdatePolicy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updatePolicy.mutate(formToJson(event.currentTarget));
  }

  function onCreateApproval(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    createApproval.mutate(formToJson(event.currentTarget));
    event.currentTarget.reset();
  }

  if (insights.isLoading || history.isLoading || (canGovernAi && governance.isLoading)) return <LoadingPanel label="Loading AI insights" />;
  if (insights.isError) return <ErrorPanel error={insights.error} title="AI insights could not load" />;
  if (history.isError) return <ErrorPanel error={history.error} title="Insight history could not load" />;
  if (canGovernAi && governance.isError) return <ErrorPanel error={governance.error} title="AI governance could not load" />;

  return (
    <div className="space-y-6">
      <SectionHeader title="AI Insights" description="Forecasting, recommendations, anomaly detection, inventory demand signals, and generated business summaries." action={<button className="btn-primary" type="button" disabled={generate.isPending} onClick={() => generate.mutate()}><Sparkles size={16} />Generate insights</button>} />
      <MutationError error={generate.error} />

      <section className="grid gap-4 md:grid-cols-2">
        {insights.data?.length ? insights.data.map((insight) => (
          <article key={insight.title} className="panel p-5">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <Bot size={18} className="text-blue-600" />
                <h2 className="text-base font-semibold text-slate-950">{insight.title}</h2>
              </div>
              <StatusBadge value={insight.type} />
            </div>
            <p className="text-sm leading-6 text-slate-600">{insight.summary}</p>
            <div className="mt-4 h-2 rounded-full bg-slate-100">
              <div className="h-2 rounded-full bg-emerald-500" style={{ width: `${Math.round(Number(insight.confidence) * 100)}%` }} />
            </div>
          </article>
        )) : <EmptyState title="No insights yet" description="Generate insights after business data is available." />}
      </section>

      <section className="panel p-5">
        <h2 className="text-base font-semibold text-slate-950">Insight History</h2>
        <div className="mt-4 divide-y divide-slate-100">
          {history.data?.length ? history.data.map((insight) => (
            <div key={insight.id ?? insight.title} className="grid gap-2 py-3 text-sm md:grid-cols-[1fr_auto_auto]">
              <span className="font-medium text-slate-950">{insight.title}</span>
              <span className="text-slate-500">{formatDate(insight.createdAt)}</span>
              <StatusBadge value={insight.type} />
            </div>
          )) : <EmptyState title="No insight history" description="Generated insights will be stored here." />}
        </div>
      </section>

      {canGovernAi ? (
        <section className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
          <form className="panel p-5" onSubmit={onUpdatePolicy}>
            <div className="mb-4 flex items-center gap-2">
              <ShieldCheck size={18} className="text-blue-600" />
              <h2 className="text-base font-semibold text-slate-950">AI Governance</h2>
            </div>
            <div className="grid gap-3">
              <input className="field" name="monthlyBudget" type="number" min="0" step="1" defaultValue={Number(governance.data?.policy.monthlyBudget ?? 25)} aria-label="Monthly AI budget" />
              <input className="field" name="monthlyTokenQuota" type="number" min="0" step="1000" defaultValue={governance.data?.policy.monthlyTokenQuota ?? 100000} aria-label="Monthly token quota" />
              <input className="field" name="alertEmail" type="email" defaultValue={governance.data?.policy.alertEmail ?? ""} placeholder="Alert email" aria-label="Alert email" />
              <div className="grid gap-2 text-sm text-slate-600">
                <input type="hidden" name="requireApprovalForBulk" value="false" />
                <label className="flex items-center gap-2"><input type="checkbox" name="requireApprovalForBulk" value="true" defaultChecked={governance.data?.policy.requireApprovalForBulk ?? true} /> Require approval for bulk actions</label>
                <input type="hidden" name="requireApprovalForHighImpact" value="false" />
                <label className="flex items-center gap-2"><input type="checkbox" name="requireApprovalForHighImpact" value="true" defaultChecked={governance.data?.policy.requireApprovalForHighImpact ?? true} /> Require approval for high-impact actions</label>
              </div>
              <MutationError error={updatePolicy.error} />
              <button className="btn-primary" disabled={updatePolicy.isPending}>Save policy</button>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              <div className="rounded-md border border-slate-200 p-3">
                <p className="text-xs text-slate-500">Requests</p>
                <p className="text-lg font-semibold text-slate-950">{governance.data?.monthUsage.requestCount ?? 0}</p>
              </div>
              <div className="rounded-md border border-slate-200 p-3">
                <p className="text-xs text-slate-500">Tokens</p>
                <p className="text-lg font-semibold text-slate-950">{governance.data?.monthUsage.totalTokens ?? 0}</p>
              </div>
              <div className="rounded-md border border-slate-200 p-3">
                <p className="text-xs text-slate-500">Cost</p>
                <p className="text-lg font-semibold text-slate-950">{formatMoney(governance.data?.monthUsage.estimatedCost ?? 0, user?.organization.currency)}</p>
              </div>
            </div>
          </form>

          <div className="grid gap-4">
            <div className="panel p-5">
              <h2 className="text-base font-semibold text-slate-950">Prompt Audit</h2>
              <div className="mt-4 divide-y divide-slate-100">
                {governance.data?.promptAudits.length ? governance.data.promptAudits.slice(0, 5).map((audit) => (
                  <div key={audit.id} className="grid gap-2 py-3 text-sm md:grid-cols-[1fr_auto_auto]">
                    <span className="font-medium text-slate-950">{audit.feature}</span>
                    <span className="text-slate-500">{audit.model}</span>
                    <span className="text-slate-500">{formatDate(audit.createdAt)}</span>
                  </div>
                )) : <EmptyState title="No prompt audits" description="OpenAI requests will be logged here when configured." />}
              </div>
            </div>

            <form className="panel p-5" onSubmit={onCreateApproval}>
              <h2 className="text-base font-semibold text-slate-950">Approval Queue</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
                <input className="field" name="action" placeholder="Action requiring approval" aria-label="Approval action" required />
                <select className="field" name="riskLevel" defaultValue="HIGH" aria-label="Risk level">
                  <option>LOW</option>
                  <option>MEDIUM</option>
                  <option>HIGH</option>
                  <option>CRITICAL</option>
                </select>
                <button className="btn-primary" disabled={createApproval.isPending}>Request</button>
              </div>
              <MutationError error={createApproval.error} />
              <div className="mt-4 divide-y divide-slate-100">
                {governance.data?.approvals.length ? governance.data.approvals.slice(0, 5).map((approval) => (
                  <div key={approval.id} className="grid gap-2 py-3 text-sm md:grid-cols-[1fr_auto_auto]">
                    <span className="font-medium text-slate-950">{approval.action}</span>
                    <StatusBadge value={approval.riskLevel} />
                    <StatusBadge value={approval.status} />
                  </div>
                )) : <EmptyState title="No approval requests" description="High-impact AI actions can be staged for admin approval." />}
              </div>
            </form>
          </div>
        </section>
      ) : null}
    </div>
  );
}
