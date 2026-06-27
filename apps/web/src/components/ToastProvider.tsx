import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { CheckCircle2, CircleAlert, X } from "lucide-react";
import { useI18n } from "../i18n/I18nProvider";

type ToastTone = "success" | "error";
type Toast = { id: number; message: string; tone: ToastTone };
type ToastContextValue = {
  success: (message: string) => void;
  error: (message: string) => void;
};

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t, direction } = useI18n();
  const [toasts, setToasts] = useState<Toast[]>([]);

  const show = useCallback((message: string, tone: ToastTone) => {
    const id = Date.now() + Math.random();
    setToasts((current) => [...current, { id, message, tone }]);
    window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 4500);
  }, []);

  const value = useMemo(() => ({
    success: (message: string) => show(message, "success"),
    error: (message: string) => show(message, "error")
  }), [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className={`fixed bottom-4 z-[100] grid w-[min(24rem,calc(100vw-2rem))] gap-2 ${direction === "rtl" ? "left-4" : "right-4"}`} aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} role={toast.tone === "error" ? "alert" : "status"} className={`flex items-start gap-3 rounded-md border bg-white p-3 shadow-soft ${toast.tone === "error" ? "border-rose-200" : "border-emerald-200"}`}>
            {toast.tone === "error" ? <CircleAlert className="mt-0.5 text-rose-600" size={18} /> : <CheckCircle2 className="mt-0.5 text-emerald-600" size={18} />}
            <p className="flex-1 text-sm font-medium text-slate-800">{toast.message}</p>
            <button className="text-slate-400 hover:text-slate-800" aria-label={t("common.close")} onClick={() => setToasts((current) => current.filter((item) => item.id !== toast.id))}><X size={16} /></button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider");
  return context;
}
