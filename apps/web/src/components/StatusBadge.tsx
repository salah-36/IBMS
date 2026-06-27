import { cx } from "../lib/format";
import { useI18n, type TranslationKey } from "../i18n/I18nProvider";

const variants: Record<string, string> = {
  ACTIVE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  TRIALING: "bg-blue-50 text-blue-700 ring-blue-200",
  PAID: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  COMPLETED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  CONFIRMED: "bg-blue-50 text-blue-700 ring-blue-200",
  SENT: "bg-blue-50 text-blue-700 ring-blue-200",
  QUALIFIED: "bg-blue-50 text-blue-700 ring-blue-200",
  PROPOSAL: "bg-violet-50 text-violet-700 ring-violet-200",
  OVERDUE: "bg-rose-50 text-rose-700 ring-rose-200",
  PAST_DUE: "bg-rose-50 text-rose-700 ring-rose-200",
  INCOMPLETE: "bg-amber-50 text-amber-700 ring-amber-200",
  CANCELLED: "bg-slate-100 text-slate-700 ring-slate-200",
  ACTION_REQUIRED: "bg-amber-50 text-amber-700 ring-amber-200",
  LOW: "bg-amber-50 text-amber-700 ring-amber-200",
  DRAFT: "bg-slate-100 text-slate-700 ring-slate-200"
};

export function StatusBadge({ value }: { value: string }) {
  const { t } = useI18n();
  const key = `status.${value}` as TranslationKey;
  return (
    <span className={cx("inline-flex items-center rounded-md px-2 py-1 text-xs font-semibold ring-1 ring-inset", variants[value] ?? "bg-slate-100 text-slate-700 ring-slate-200")}>
      {t(key) ?? value.replaceAll("_", " ")}
    </span>
  );
}
