import React, { Suspense, lazy } from "react";
import ReactDOM from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router-dom";
import { AuthProvider } from "./state/auth";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AppShell } from "./components/AppShell";
import { PermissionRoute } from "./components/PermissionRoute";
import { ToastProvider } from "./components/ToastProvider";
import { I18nProvider } from "./i18n/I18nProvider";
import { PublicSiteLayout } from "./components/PublicSiteLayout";
import "./index.css";

const LoginPage = lazy(() => import("./pages/LoginPage").then((module) => ({ default: module.LoginPage })));
const DashboardPage = lazy(() => import("./pages/DashboardPage").then((module) => ({ default: module.DashboardPage })));
const CrmPage = lazy(() => import("./pages/CrmPage").then((module) => ({ default: module.CrmPage })));
const InventoryPage = lazy(() => import("./pages/InventoryPage").then((module) => ({ default: module.InventoryPage })));
const SalesPage = lazy(() => import("./pages/SalesPage").then((module) => ({ default: module.SalesPage })));
const AccountingPage = lazy(() => import("./pages/AccountingPage").then((module) => ({ default: module.AccountingPage })));
const EmployeesPage = lazy(() => import("./pages/EmployeesPage").then((module) => ({ default: module.EmployeesPage })));
const AiInsightsPage = lazy(() => import("./pages/AiInsightsPage").then((module) => ({ default: module.AiInsightsPage })));
const ReportsPage = lazy(() => import("./pages/ReportsPage").then((module) => ({ default: module.ReportsPage })));
const WorkflowsPage = lazy(() => import("./pages/WorkflowsPage").then((module) => ({ default: module.WorkflowsPage })));
const AdminPage = lazy(() => import("./pages/AdminPage").then((module) => ({ default: module.AdminPage })));
const PreferencesPage = lazy(() => import("./pages/PreferencesPage").then((module) => ({ default: module.PreferencesPage })));
const OnboardingPage = lazy(() => import("./pages/OnboardingPage").then((module) => ({ default: module.OnboardingPage })));
const HomePage = lazy(() => import("./pages/PublicPages").then((module) => ({ default: module.HomePage })));
const FeaturesPage = lazy(() => import("./pages/PublicPages").then((module) => ({ default: module.FeaturesPage })));
const PricingPage = lazy(() => import("./pages/PublicPages").then((module) => ({ default: module.PricingPage })));
const HelpPage = lazy(() => import("./pages/PublicPages").then((module) => ({ default: module.HelpPage })));
const ContactPage = lazy(() => import("./pages/PublicPages").then((module) => ({ default: module.ContactPage })));
const LegalPage = lazy(() => import("./pages/PublicPages").then((module) => ({ default: module.LegalPage })));

function screen(element: React.ReactNode) {
  return <Suspense fallback={<div className="panel h-80 animate-pulse" />}>{element}</Suspense>;
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 30_000
    }
  }
});

const router = createBrowserRouter([
  { path: "/login", element: screen(<LoginPage />) },
  {
    path: "/",
    element: <PublicSiteLayout />,
    children: [
      { index: true, element: screen(<HomePage />) },
      { path: "features", element: screen(<FeaturesPage />) },
      { path: "pricing", element: screen(<PricingPage />) },
      { path: "help", element: screen(<HelpPage />) },
      { path: "contact", element: screen(<ContactPage />) },
      { path: "legal/:document", element: screen(<LegalPage />) }
    ]
  },
  {
    element: (
      <ProtectedRoute>
        <AppShell />
      </ProtectedRoute>
    ),
    children: [
      { path: "/dashboard", element: screen(<PermissionRoute permission="dashboard:read"><DashboardPage /></PermissionRoute>) },
      { path: "/crm", element: screen(<PermissionRoute permission="crm:read"><CrmPage /></PermissionRoute>) },
      { path: "/inventory", element: screen(<PermissionRoute permission="inventory:read"><InventoryPage /></PermissionRoute>) },
      { path: "/sales", element: screen(<PermissionRoute permission="sales:read"><SalesPage /></PermissionRoute>) },
      { path: "/accounting", element: screen(<PermissionRoute permission="accounting:read"><AccountingPage /></PermissionRoute>) },
      { path: "/employees", element: screen(<PermissionRoute permission="employees:read"><EmployeesPage /></PermissionRoute>) },
      { path: "/ai", element: screen(<PermissionRoute permission="ai:read"><AiInsightsPage /></PermissionRoute>) },
      { path: "/reports", element: screen(<PermissionRoute permission="reports:read"><ReportsPage /></PermissionRoute>) },
      { path: "/workflows", element: screen(<PermissionRoute permission="workflows:read"><WorkflowsPage /></PermissionRoute>) },
      { path: "/admin", element: screen(<PermissionRoute permission="admin:*"><AdminPage /></PermissionRoute>) },
      { path: "/onboarding", element: screen(<PermissionRoute permission="admin:*"><OnboardingPage /></PermissionRoute>) },
      { path: "/preferences", element: screen(<PreferencesPage />) }
    ]
  },
  { path: "*", element: <Navigate to="/" replace /> }
]);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <I18nProvider>
          <ToastProvider>
            <RouterProvider router={router} />
          </ToastProvider>
        </I18nProvider>
      </AuthProvider>
    </QueryClientProvider>
  </React.StrictMode>
);
