import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, FileText } from "lucide-react";
import { apiRequest } from "../lib/api";
import { formatDate } from "../lib/format";
import { useAuth } from "../state/auth";
import { SectionHeader } from "../components/SectionHeader";
import { EmptyState, ErrorPanel, LoadingPanel, MutationError } from "../components/AsyncState";

type Report = { id: string; name: string; type: string; summary?: string; createdAt: string };

export function ReportsPage() {
  const { accessToken } = useAuth();
  const queryClient = useQueryClient();
  const reports = useQuery({
    queryKey: ["reports"],
    queryFn: async () => (await apiRequest<Report[]>("/reports", { token: accessToken })).data
  });
  const generateSummary = useMutation({
    mutationFn: async () => apiRequest("/reports/executive-summary", { method: "POST", token: accessToken }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["reports"] })
  });

  if (reports.isLoading) return <LoadingPanel label="Loading reports" />;
  if (reports.isError) return <ErrorPanel error={reports.error} title="Reports could not load" />;

  return (
    <div className="space-y-6">
      <SectionHeader title="Reports" description="Executive summaries, operational reporting, and generated analytics records." action={<button className="btn-primary" type="button" disabled={generateSummary.isPending} onClick={() => generateSummary.mutate()}><BarChart3 size={16} />Executive summary</button>} />
      <MutationError error={generateSummary.error} />

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {reports.data?.length ? reports.data.map((report) => (
          <article key={report.id} className="panel p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileText size={18} className="text-blue-600" />
                <h2 className="text-base font-semibold text-slate-950">{report.name}</h2>
              </div>
              <span className="rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600">{report.type}</span>
            </div>
            <p className="min-h-12 text-sm leading-6 text-slate-600">{report.summary ?? "Report generated and stored for this organization."}</p>
            <p className="mt-4 text-xs font-medium text-slate-500">{formatDate(report.createdAt)}</p>
          </article>
        )) : <EmptyState title="No reports yet" description="Generate an executive summary to create the first report." />}
      </section>
    </div>
  );
}
