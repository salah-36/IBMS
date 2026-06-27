import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Banknote, Boxes, BriefcaseBusiness, DollarSign, TrendingUp, Users } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiRequest } from "../lib/api";
import { useAuth } from "../state/auth";
import { SectionHeader } from "../components/SectionHeader";
import { StatCard } from "../components/StatCard";
import { StatusBadge } from "../components/StatusBadge";
import { EmptyState, ErrorPanel, LoadingPanel } from "../components/AsyncState";
import { useI18n } from "../i18n/I18nProvider";

type DashboardData = {
  visibility?: { finance: boolean; people: boolean; ai: boolean };
  kpis: {
    revenue: number | null;
    expenses: number | null;
    profit: number | null;
    customers: number;
    activeEmployees: number;
    ordersThisMonth: number;
    unpaidInvoices: number | null;
    pipelineValue: number;
    lowStockCount: number;
  };
  salesTrend: Array<{ month: string; revenue: number; expenses: number }>;
  inventoryAlerts: Array<{ id: string; sku: string; name: string; stockQuantity: number; reorderLevel: number }>;
  employeePerformance: Array<{ department: string; employees: number; avgScore: number }>;
  recentActivities: Array<{ id: string; type: string; title: string; amount?: number; body?: string; createdAt: string }>;
  aiRecommendations: Array<{ title: string; summary: string; confidence: number; type: string }>;
};

export function DashboardPage() {
  const { accessToken } = useAuth();
  const { t, money, number } = useI18n();
  const { data, error, isError, isLoading } = useQuery({
    queryKey: ["dashboard"],
    queryFn: async () => (await apiRequest<DashboardData>("/dashboard", { token: accessToken })).data
  });

  if (isLoading) {
    return <LoadingPanel label={t("dashboard.loading")} />;
  }

  if (isError || !data) {
    return <ErrorPanel error={error} title={t("dashboard.error")} />;
  }

  const visibility = data.visibility ?? { finance: false, people: false, ai: false };

  return (
    <div className="space-y-6">
      <SectionHeader title={t("dashboard.title")} description={t("dashboard.description")} />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {visibility.finance ? <StatCard label={t("dashboard.revenue")} value={money(data.kpis.revenue)} tone="emerald" icon={DollarSign} /> : <StatCard label={t("dashboard.customers")} value={number(data.kpis.customers)} tone="blue" icon={Users} />}
        {visibility.finance ? <StatCard label={t("dashboard.profit")} value={money(data.kpis.profit)} tone={(data.kpis.profit ?? 0) >= 0 ? "blue" : "rose"} icon={TrendingUp} /> : <StatCard label={t("dashboard.ordersMonth")} value={number(data.kpis.ordersThisMonth)} tone="slate" icon={BriefcaseBusiness} />}
        <StatCard label={t("dashboard.pipeline")} value={money(data.kpis.pipelineValue)} tone="amber" icon={BriefcaseBusiness} />
        <StatCard label={t("dashboard.lowStock")} value={number(data.kpis.lowStockCount)} tone="rose" icon={AlertTriangle} />
      </section>

      {visibility.finance || visibility.people ? <section className={`grid gap-4 ${visibility.finance && visibility.people ? "xl:grid-cols-[1.5fr_1fr]" : ""}`}>
        {visibility.finance ? <div className="panel p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-950">{t("dashboard.revenueExpenses")}</h2>
            <StatusBadge value="ACTIVE" />
          </div>
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.salesTrend}>
                <defs>
                  <linearGradient id="revenue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis tickLine={false} axisLine={false} fontSize={12} />
                <Tooltip formatter={(value) => money(Number(value))} />
                <Area type="monotone" dataKey="revenue" stroke="#059669" fill="url(#revenue)" strokeWidth={3} />
                <Area type="monotone" dataKey="expenses" stroke="#f59e0b" fill="transparent" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div> : null}

        {visibility.people ? <div className="panel p-5">
          <h2 className="text-base font-semibold text-slate-950">{t("dashboard.employeePerformance")}</h2>
          <div className="mt-4 h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.employeePerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="department" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis tickLine={false} axisLine={false} fontSize={12} />
                <Tooltip />
                <Bar dataKey="avgScore" fill="#2563eb" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div> : null}
      </section> : null}

      <section className="grid gap-4 lg:grid-cols-3">
        <div className="panel p-5">
          <div className="mb-4 flex items-center gap-2">
            <Boxes size={18} className="text-amber-600" />
            <h2 className="text-base font-semibold text-slate-950">{t("dashboard.inventoryAlerts")}</h2>
          </div>
          <div className="space-y-3">
            {data.inventoryAlerts.length ? data.inventoryAlerts.map((product) => (
              <div key={product.id} className="flex items-center justify-between gap-3 rounded-md border border-slate-200 p-3">
                <div>
                  <p className="text-sm font-semibold text-slate-950">{product.name}</p>
                  <p className="text-xs text-slate-500">{product.sku}</p>
                </div>
                <span className="text-sm font-semibold text-amber-700">{product.stockQuantity}/{product.reorderLevel}</span>
              </div>
            )) : <p className="text-sm text-slate-500">{t("dashboard.noStock")}</p>}
          </div>
        </div>

        <div className="panel p-5">
          <div className="mb-4 flex items-center gap-2">
            <Users size={18} className="text-blue-600" />
            <h2 className="text-base font-semibold text-slate-950">{t("dashboard.recentActivity")}</h2>
          </div>
          <div className="space-y-3">
            {data.recentActivities.length ? data.recentActivities.map((activity) => (
              <div key={activity.id} className="rounded-md border border-slate-200 p-3">
                <p className="text-sm font-semibold text-slate-950">{activity.title}</p>
                {activity.body ? <p className="mt-1 text-xs text-slate-500">{activity.body}</p> : null}
              </div>
            )) : <EmptyState title={t("dashboard.noActivity")} description={t("dashboard.noActivityDescription")} />}
          </div>
        </div>

        {visibility.ai ? <div className="panel p-5">
          <div className="mb-4 flex items-center gap-2">
            <Banknote size={18} className="text-emerald-600" />
            <h2 className="text-base font-semibold text-slate-950">{t("dashboard.aiRecommendations")}</h2>
          </div>
          <div className="space-y-3">
            {data.aiRecommendations.length ? data.aiRecommendations.map((insight) => (
              <div key={insight.title} className="rounded-md border border-slate-200 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-950">{insight.title}</p>
                  <span className="text-xs font-semibold text-emerald-700">{Math.round(insight.confidence * 100)}%</span>
                </div>
                <p className="text-xs leading-5 text-slate-500">{insight.summary}</p>
              </div>
            )) : <EmptyState title={t("dashboard.noRecommendations")} description={t("dashboard.noRecommendationsDescription")} />}
          </div>
        </div> : null}
      </section>
    </div>
  );
}
