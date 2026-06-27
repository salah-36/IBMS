import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Circle, Rocket } from "lucide-react";
import { Link } from "react-router-dom";
import { apiRequest } from "../lib/api";
import { useAuth } from "../state/auth";
import { useToast } from "../components/ToastProvider";
import { ErrorPanel, LoadingPanel } from "../components/AsyncState";
import { SectionHeader } from "../components/SectionHeader";

type Onboarding = {
  completedAt: string | null;
  completedSteps: number;
  totalSteps: number;
  steps: Array<{ key: string; title: string; completed: boolean; actionUrl: string }>;
};

export function OnboardingPage() {
  const { accessToken } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const onboarding = useQuery({ queryKey: ["onboarding"], queryFn: async () => (await apiRequest<Onboarding>("/onboarding", { token: accessToken })).data });
  const complete = useMutation({
    mutationFn: async () => apiRequest("/onboarding/complete", { method: "POST", token: accessToken }),
    onSuccess: () => {
      toast.success("Workspace setup marked complete");
      void queryClient.invalidateQueries({ queryKey: ["onboarding"] });
    },
    onError: (error: Error) => toast.error(error.message)
  });
  if (onboarding.isLoading) return <LoadingPanel label="Loading setup checklist" />;
  if (onboarding.isError || !onboarding.data) return <ErrorPanel title="Setup checklist could not load" error={onboarding.error} />;
  const progress = Math.round((onboarding.data.completedSteps / onboarding.data.totalSteps) * 100);
  return <div className="space-y-6"><SectionHeader title="Workspace setup" description="Complete the essential steps before inviting your full team or taking live payments." /><section className="panel overflow-hidden"><div className="border-b border-slate-200 p-6"><div className="flex items-center justify-between gap-4"><div className="flex items-center gap-3"><Rocket className="text-blue-700" /><div><p className="font-semibold">{onboarding.data.completedSteps} of {onboarding.data.totalSteps} steps complete</p><p className="text-sm text-slate-500">{onboarding.data.completedAt ? "Setup has been marked complete." : "Your progress updates automatically."}</p></div></div><span className="text-sm font-semibold text-blue-700">{progress}%</span></div><div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-blue-700 transition-all" style={{ width: `${progress}%` }} /></div></div><div className="divide-y divide-slate-200">{onboarding.data.steps.map((step) => <div key={step.key} className="flex items-center justify-between gap-4 p-5"><div className="flex items-center gap-3">{step.completed ? <CheckCircle2 className="text-emerald-600" size={20} /> : <Circle className="text-slate-300" size={20} />}<span className="text-sm font-medium">{step.title}</span></div><Link className="btn-secondary" to={step.actionUrl}>{step.completed ? "Review" : "Complete"}</Link></div>)}</div><div className="flex justify-end border-t border-slate-200 p-5"><button className="btn-primary" disabled={complete.isPending || progress < 80} onClick={() => complete.mutate()}>{complete.isPending ? "Saving..." : "Mark setup complete"}</button></div></section></div>;
}
