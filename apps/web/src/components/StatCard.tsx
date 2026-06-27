import type { LucideIcon } from "lucide-react";
import { cx } from "../lib/format";

type StatCardProps = {
  label: string;
  value: string;
  tone: "blue" | "emerald" | "amber" | "rose" | "slate";
  icon: LucideIcon;
};

const tones = {
  blue: "bg-blue-50 text-blue-700",
  emerald: "bg-emerald-50 text-emerald-700",
  amber: "bg-amber-50 text-amber-700",
  rose: "bg-rose-50 text-rose-700",
  slate: "bg-slate-100 text-slate-700"
};

export function StatCard({ label, value, tone, icon: Icon }: StatCardProps) {
  return (
    <article className="panel p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-2 text-2xl font-semibold text-slate-950">{value}</p>
        </div>
        <span className={cx("flex h-11 w-11 shrink-0 items-center justify-center rounded-md", tones[tone])}>
          <Icon size={21} aria-hidden="true" />
        </span>
      </div>
    </article>
  );
}
