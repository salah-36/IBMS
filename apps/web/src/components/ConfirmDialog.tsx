import type { ReactNode } from "react";
import { useI18n } from "../i18n/I18nProvider";

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  pending,
  tone = "danger",
  onCancel,
  onConfirm,
  children
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  pending?: boolean;
  tone?: "danger" | "primary";
  onCancel: () => void;
  onConfirm: () => void;
  children?: ReactNode;
}) {
  const { t } = useI18n();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/40 p-4" role="presentation" onMouseDown={onCancel}>
      <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-5 shadow-soft" role="dialog" aria-modal="true" aria-labelledby="confirm-title" onMouseDown={(event) => event.stopPropagation()}>
        <h2 id="confirm-title" className="text-lg font-semibold text-slate-950">{title}</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
        {children ? <div className="mt-4">{children}</div> : null}
        <div className="mt-5 flex justify-end gap-2">
          <button className="btn-secondary" type="button" onClick={onCancel} disabled={pending}>{t("common.cancel")}</button>
          <button className={tone === "danger" ? "btn-danger" : "btn-primary"} type="button" onClick={onConfirm} disabled={pending}>{pending ? t("common.working") : confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
