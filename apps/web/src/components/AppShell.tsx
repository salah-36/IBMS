import { Link, Outlet, NavLink, useLocation } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, Bell, Bot, Boxes, BriefcaseBusiness, ClipboardList, DollarSign, FileText, Languages, LayoutDashboard, LogOut, Menu, Rocket, Settings, Shield, Users, Workflow, X } from "lucide-react";
import { useEffect, useState } from "react";
import { apiRequest } from "../lib/api";
import { cx } from "../lib/format";
import { useAuth } from "../state/auth";
import { useI18n, type TranslationKey } from "../i18n/I18nProvider";
import type { Currency, Language } from "../lib/format";
import { useToast } from "./ToastProvider";

const navItems = [
  { to: "/dashboard", label: "nav.dashboard", icon: LayoutDashboard, permission: "dashboard:read" },
  { to: "/crm", label: "nav.crm", icon: Users, permission: "crm:read" },
  { to: "/inventory", label: "nav.inventory", icon: Boxes, permission: "inventory:read" },
  { to: "/sales", label: "nav.sales", icon: BriefcaseBusiness, permission: "sales:read" },
  { to: "/accounting", label: "nav.accounting", icon: DollarSign, permission: "accounting:read" },
  { to: "/employees", label: "nav.employees", icon: ClipboardList, permission: "employees:read" },
  { to: "/ai", label: "nav.ai", icon: Bot, permission: "ai:read" },
  { to: "/reports", label: "nav.reports", icon: BarChart3, permission: "reports:read" },
  { to: "/workflows", label: "nav.workflows", icon: Workflow, permission: "workflows:read" },
  { to: "/admin", label: "nav.admin", icon: Shield, permission: "admin:*" },
  { to: "/onboarding", label: "nav.onboarding", icon: Rocket, permission: "admin:*" },
  { to: "/preferences", label: "nav.preferences", icon: Settings, permission: null }
];

type NotificationItem = {
  id: string;
  title: string;
  body: string;
  type: string;
  readAt?: string | null;
  actionUrl?: string | null;
};

export function AppShell() {
  const [open, setOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const { user, accessToken, logout, hasPermission } = useAuth();
  const { t, direction, preferences, updatePreferences, translateDocument } = useI18n();
  const toast = useToast();
  const location = useLocation();
  const queryClient = useQueryClient();

  const notifications = useQuery({
    queryKey: ["notifications"],
    enabled: Boolean(accessToken),
    queryFn: async () => (await apiRequest<NotificationItem[]>("/notifications", { token: accessToken })).data
  });

  const markRead = useMutation({
    mutationFn: async (id: string) => apiRequest(`/notifications/${id}/read`, { method: "PATCH", token: accessToken }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] })
  });

  const unreadCount = notifications.data?.filter((item) => !item.readAt).length ?? 0;

  useEffect(() => {
    const frame = requestAnimationFrame(translateDocument);
    return () => cancelAnimationFrame(frame);
  }, [location.pathname, translateDocument]);

  const sidebar = (
    <aside className="flex h-full w-72 flex-col border-e border-slate-200 bg-white">
      <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-md bg-slate-950 text-sm font-bold text-white">IB</div>
          <div>
            <p className="text-sm font-semibold text-slate-950">IBMS</p>
            <p className="text-xs text-slate-500">{user?.organization.name}</p>
          </div>
        </div>
        <button className="icon-button lg:hidden" aria-label={t("common.closeNavigation")} onClick={() => setOpen(false)}>
          <X size={18} />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {navItems.filter((item) => !item.permission || hasPermission(item.permission)).map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={() => setOpen(false)}
            className={({ isActive }) =>
              cx(
                "flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium transition",
                isActive ? "bg-slate-950 text-white" : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"
              )
            }
          >
            <item.icon size={18} aria-hidden="true" />
            <span>{t(item.label as TranslationKey)}</span>
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-slate-200 p-4">
        <div className="mb-3 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md bg-blue-50 text-sm font-semibold text-blue-700">{user?.name.slice(0, 2).toUpperCase()}</div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-950">{user?.name}</p>
            <p className="truncate text-xs text-slate-500">{user?.roles.join(", ")}</p>
          </div>
        </div>
        <button className="btn-secondary w-full" onClick={() => void logout()}>
          <LogOut size={16} />
          {t("app.signOut")}
        </button>
      </div>
    </aside>
  );

  return (
    <div className="min-h-screen bg-slate-50">
      <div className={cx("hidden lg:fixed lg:inset-y-0 lg:flex", direction === "rtl" ? "lg:right-0" : "lg:left-0")}>{sidebar}</div>
      {open ? <div className="fixed inset-0 z-40 bg-slate-950/30 lg:hidden" onClick={() => setOpen(false)} /> : null}
      <div className={cx("fixed inset-y-0 z-50 transition lg:hidden", direction === "rtl" ? "right-0" : "left-0", open ? "translate-x-0" : direction === "rtl" ? "translate-x-full" : "-translate-x-full")}>{sidebar}</div>

      <div className={direction === "rtl" ? "lg:pr-72" : "lg:pl-72"}>
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
          <button className="icon-button lg:hidden" aria-label={t("common.openNavigation")} onClick={() => setOpen(true)}>
            <Menu size={18} />
          </button>
          <div className="hidden text-sm font-medium text-slate-500 lg:block">{t("app.workspace")}</div>
          <div className="relative flex items-center gap-2">
            <label className="relative hidden sm:block">
              <Languages className="pointer-events-none absolute start-2.5 top-2.5 text-slate-500" size={16} />
              <select data-testid="language-switcher" className="h-10 rounded-md border border-slate-200 bg-white ps-8 pe-2 text-sm font-semibold text-slate-700" aria-label={t("preferences.language")} value={preferences.language} onChange={(event) => {
                void updatePreferences({ ...preferences, language: event.target.value as Language })
                  .then(() => toast.success(t("preferences.saved")))
                  .catch((error: Error) => toast.error(error.message));
              }}>
                <option value="en">EN</option><option value="fr">FR</option><option value="ar">AR</option><option value="es">ES</option>
              </select>
            </label>
            <select data-testid="currency-switcher" className="h-10 rounded-md border border-slate-200 bg-white px-2 text-sm font-semibold text-slate-700" aria-label={t("preferences.currency")} value={preferences.currency} onChange={(event) => {
              void updatePreferences({ ...preferences, currency: event.target.value as Currency })
                .then(() => toast.success(t("preferences.saved")))
                .catch((error: Error) => toast.error(error.message));
            }}>
              <option>USD</option><option>EUR</option><option>MAD</option><option>GBP</option>
            </select>
            <button className="icon-button relative" aria-label="Notifications" onClick={() => setNotificationsOpen((value) => !value)}>
              <Bell size={18} />
              {unreadCount ? (
                <span className="absolute -right-1 -top-1 min-w-5 rounded-full bg-rose-600 px-1 text-xs font-semibold text-white">
                  {unreadCount}
                </span>
              ) : null}
            </button>
            {hasPermission("reports:read") ? <Link className="icon-button" aria-label="Reports" to="/reports"><FileText size={18} /></Link> : null}

            {notificationsOpen ? (
              <div className="absolute end-0 top-12 z-50 w-[min(22rem,calc(100vw-2rem))] rounded-lg border border-slate-200 bg-white p-3 shadow-soft">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-slate-950">{t("notifications.title")}</p>
                  <button className="text-xs font-medium text-slate-500 hover:text-slate-950" onClick={() => setNotificationsOpen(false)}>
                    {t("common.close")}
                  </button>
                </div>
                <div className="max-h-80 space-y-2 overflow-y-auto">
                  {notifications.isLoading ? <p className="p-3 text-sm text-slate-500">{t("notifications.loading")}</p> : null}
                  {notifications.isError ? <p className="p-3 text-sm text-rose-700">{t("notifications.error")}</p> : null}
                  {!notifications.isLoading && !notifications.data?.length ? <p className="p-3 text-sm text-slate-500">{t("notifications.empty")}</p> : null}
                  {notifications.data?.map((notification) => (
                    <div key={notification.id} className={cx("rounded-md border p-3", notification.readAt ? "border-slate-100 bg-white" : "border-blue-100 bg-blue-50")}>
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-slate-950">{notification.title}</p>
                          <p className="mt-1 text-xs leading-5 text-slate-600">{notification.body}</p>
                        </div>
                        {!notification.readAt ? (
                          <button className="text-xs font-semibold text-blue-700 hover:text-blue-900" onClick={() => markRead.mutate(notification.id)}>
                            {t("common.read")}
                          </button>
                        ) : null}
                      </div>
                      {notification.actionUrl ? (
                        <Link className="mt-2 inline-block text-xs font-semibold text-slate-700 hover:text-slate-950" to={notification.actionUrl} onClick={() => setNotificationsOpen(false)}>
                          {t("common.open")}
                        </Link>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
