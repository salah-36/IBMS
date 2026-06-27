import { AlertCircle, Inbox } from "lucide-react";
import { errorMessage } from "../lib/form";

export function LoadingPanel({ label = "Loading" }: { label?: string }) {
  return (
    <div className="panel flex min-h-48 items-center justify-center p-6" role="status" aria-live="polite">
      <div className="text-center">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-blue-600" />
        <p className="mt-3 text-sm font-medium text-slate-500">{label}</p>
      </div>
    </div>
  );
}

export function ErrorPanel({ error, title = "Could not load this section" }: { error: unknown; title?: string }) {
  return (
    <div className="panel border-rose-200 bg-rose-50 p-5 text-rose-800" role="alert">
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 shrink-0" size={18} />
        <div>
          <p className="text-sm font-semibold">{title}</p>
          <p className="mt-1 text-sm text-rose-700">{errorMessage(error)}</p>
        </div>
      </div>
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="rounded-md border border-dashed border-slate-200 p-6 text-center">
      <Inbox className="mx-auto text-slate-400" size={24} />
      <p className="mt-3 text-sm font-semibold text-slate-700">{title}</p>
      <p className="mt-1 text-sm text-slate-500">{description}</p>
    </div>
  );
}

export function MutationError({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">
      {errorMessage(error)}
    </p>
  );
}
