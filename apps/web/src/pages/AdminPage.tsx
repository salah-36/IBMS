import { FormEvent, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Ban, Building2, CreditCard, Download, Edit3, FileUp, KeyRound, Lock, RotateCcw, Search, ShieldCheck, Trash2, Undo2, UserCog, UserPlus, Users } from "lucide-react";
import { apiRequest, buildQuery, downloadApiFile } from "../lib/api";
import { billingIntervals, billingPrice, monthlyEquivalent, savingsPercentage, type BillingInterval, type BillingPlanPricing } from "../lib/billing";
import { formToJson } from "../lib/form";
import { formatCurrency, formatDate, formatMoney, formatNumber, type Currency } from "../lib/format";
import { useAuth } from "../state/auth";
import { SectionHeader } from "../components/SectionHeader";
import { EmptyState, ErrorPanel, LoadingPanel, MutationError } from "../components/AsyncState";
import { StatusBadge } from "../components/StatusBadge";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useToast } from "../components/ToastProvider";
import { startRegistration, type PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser";

type AdminOverview = {
  organization: {
    id: string;
    name: string;
    slug: string;
    currency: string;
    taxRate: string;
    timezone: string;
    locale: string;
    _count: { users: number; customers: number; products: number; invoices: number; employees: number };
  };
  users: AdminUser[];
  roles: Array<{ id: string; name: string; permissions: string[] }>;
  invitations: Array<{ id: string; email: string; roleName: string; status: string; expiresAt: string; invitationToken?: string }>;
  auditLogs: Array<{ id: string; action: string; entityType?: string | null; status: string; createdAt: string }>;
  sessions: Array<{ id: string; deviceName?: string | null; ipAddress?: string | null; revokedAt?: string | null; createdAt: string; user: { name: string; email: string } }>;
  subscription?: { status: string; billingInterval: BillingInterval; currentPeriodEnd: string; trialEndsAt?: string | null; plan: { name: string; currency: string; monthlyPrice: string; quarterlyPrice: string; annualPrice: string; maxUsers: number; maxAiCredits: number } } | null;
  aiUsage: { requests: number; totalTokens: number; estimatedCost: string };
  dataExports: Array<{ id: string; status: string; scope: string; fileUrl?: string | null; createdAt: string; completedAt?: string | null }>;
  supportTickets: Array<{ id: string; name: string; email: string; category: string; subject: string; message: string; status: string; createdAt: string }>;
};

type AdminUser = {
  id: string;
  email: string;
  name: string;
  phone?: string | null;
  isActive: boolean;
  status: "ACTIVE" | "INACTIVE" | "SUSPENDED" | "DELETED";
  suspendedAt?: string | null;
  suspensionReason?: string | null;
  deletedAt?: string | null;
  emailVerifiedAt?: string | null;
  lastLoginAt?: string | null;
  createdAt: string;
  updatedAt?: string;
  roles: string[];
};

type AdminUsersPage = {
  items: AdminUser[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
};

type AuditRecord = { id: string; action: string; entityType?: string | null; status: string; metadata?: unknown; createdAt: string };

type UserFilters = {
  page: number;
  pageSize: number;
  search: string;
  role: string;
  status: "all" | "active" | "suspended" | "deleted";
  sortBy: "name" | "email" | "createdAt" | "lastLoginAt" | "status";
  sortDir: "asc" | "desc";
};

type FileAsset = {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  type: string;
  createdAt: string;
  uploadedBy?: { name: string; email: string } | null;
};

type MetricsSnapshot = {
  startedAt: string;
  uptimeSeconds: number;
  database: { status: string; error?: string };
  requests: {
    total: number;
    errors: number;
    errorRate: number;
    averageDurationMs: number;
    p95DurationMs: number;
    p99DurationMs: number;
  };
  memory: { rss: number; heapUsed: number };
  routes: Array<{ route: string; count: number; errorCount: number; averageDurationMs: number; maxDurationMs: number }>;
};

type BillingOverview = {
  provider: string;
  subscription?: { id: string; status: string; billingInterval: BillingInterval; currentPeriodEnd: string; externalCustomerId?: string | null; externalSubscriptionId?: string | null; plan: BillingPlan } | null;
  plans: BillingPlan[];
  invoices: Array<{ id: string; number: string; status: string; amountDue: string; amountPaid: string; createdAt: string; failureReason?: string | null }>;
  metrics: { invoiceCount: number; amountDue: string; revenue: string; failedPayments: number };
};

type BillingPlan = BillingPlanPricing & {
  id: string;
  code: string;
  name: string;
  currency: string;
  monthlyPrice: string;
  quarterlyPrice: string;
  maxUsers: number;
  maxAiCredits: number;
  features: string[];
};

type SecurityProfile = {
  mfaFactors: Array<{ id: string; label: string; status: string; enabledAt?: string | null; lastUsedAt?: string | null }>;
  recoveryCodesRemaining: number;
  passkeys: Array<{ id: string; credentialId: string; deviceName?: string | null; createdAt: string; lastUsedAt?: string | null }>;
  ssoIdentities: Array<{ id: string; provider: string; email: string; createdAt: string; lastLoginAt?: string | null }>;
};

const permissionModules = [
  { label: "Dashboard", resource: "dashboard" },
  { label: "Users", resource: "users" },
  { label: "Customers", resource: "crm" },
  { label: "Projects", resource: "workflows" },
  { label: "Inventory", resource: "inventory" },
  { label: "Billing", resource: "billing" },
  { label: "Reports", resource: "reports" },
  { label: "Settings", resource: "settings" },
  { label: "Audit Logs", resource: "audit" },
  { label: "Sales", resource: "sales" },
  { label: "Accounting", resource: "accounting" },
  { label: "Employees", resource: "employees" },
  { label: "AI", resource: "ai" },
  { label: "Files", resource: "files" },
  { label: "Admin", resource: "admin" }
];

const permissionActions = [
  { label: "View", suffix: "read" },
  { label: "Create", suffix: "write" },
  { label: "Edit", suffix: "write" },
  { label: "Delete", suffix: "write" },
  { label: "Export", suffix: "export" },
  { label: "Manage", suffix: "manage" }
];

const roleTemplates: Record<string, string[]> = {
  Admin: ["*"],
  Manager: ["dashboard:read", "crm:*", "inventory:*", "sales:*", "accounting:*", "employees:*", "ai:*", "reports:*", "workflows:*", "files:*", "notifications:write"],
  Employee: ["dashboard:read", "crm:read", "inventory:read", "sales:read"],
  Auditor: ["dashboard:read", "reports:read", "accounting:read", "audit:read", "files:read"]
};

function planMoney(value: number | string, plan: BillingPlan) {
  return formatCurrency(value, plan.currency as Currency);
}

function permissionValue(resource: string, suffix: string) {
  return `${resource}:${suffix}`;
}

function hasMatrixPermission(permissions: string[], resource: string, suffix: string) {
  return permissions.includes("*") || permissions.includes(`${resource}:*`) || permissions.includes(`${resource}:manage`) || permissions.includes(permissionValue(resource, suffix));
}

function toggleMatrixPermission(permissions: string[], resource: string, suffix: string, checked: boolean) {
  const next = new Set(permissions.filter((permission) => permission !== "*"));
  const value = permissionValue(resource, suffix);
  if (checked) next.add(value);
  else next.delete(value);
  return [...next].sort();
}

function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}

export function AdminPage() {
  const { accessToken, user } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [mfaSetup, setMfaSetup] = useState<{ factorId: string; qrCodeDataUrl: string; secret: string } | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [selectedBillingInterval, setSelectedBillingInterval] = useState<BillingInterval | null>(null);
  const [planToChange, setPlanToChange] = useState<{ plan: BillingPlan; interval: BillingInterval } | null>(null);
  const [roleToDelete, setRoleToDelete] = useState<AdminOverview["roles"][number] | null>(null);
  const [roleDrafts, setRoleDrafts] = useState<Record<string, string[]>>({});
  const [roleTemplate, setRoleTemplate] = useState("Manager");
  const [userFilters, setUserFilters] = useState<UserFilters>({ page: 1, pageSize: 10, search: "", role: "", status: "all", sortBy: "createdAt", sortDir: "desc" });
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [userToEdit, setUserToEdit] = useState<AdminUser | null>(null);
  const [userToSuspend, setUserToSuspend] = useState<AdminUser | null>(null);
  const [userToDelete, setUserToDelete] = useState<AdminUser | null>(null);
  const [userToRestore, setUserToRestore] = useState<AdminUser | null>(null);
  const [userToAudit, setUserToAudit] = useState<AdminUser | null>(null);

  const overview = useQuery({
    queryKey: ["admin", "overview"],
    queryFn: async () => (await apiRequest<AdminOverview>("/admin/overview", { token: accessToken })).data
  });
  const files = useQuery({
    queryKey: ["files"],
    queryFn: async () => (await apiRequest<FileAsset[]>("/files", { token: accessToken })).data
  });
  const metrics = useQuery({
    queryKey: ["metrics"],
    queryFn: async () => (await apiRequest<MetricsSnapshot>("/metrics", { token: accessToken })).data
  });
  const billing = useQuery({
    queryKey: ["billing", "overview"],
    queryFn: async () => (await apiRequest<BillingOverview>("/billing/overview", { token: accessToken })).data
  });
  const security = useQuery({
    queryKey: ["security"],
    queryFn: async () => (await apiRequest<SecurityProfile>("/security", { token: accessToken })).data
  });
  const adminUsers = useQuery({
    queryKey: ["admin", "users", userFilters],
    queryFn: async () => (await apiRequest<AdminUsersPage>(`/admin/users${buildQuery(userFilters)}`, { token: accessToken })).data
  });
  const userAudit = useQuery({
    queryKey: ["admin", "users", userToAudit?.id, "audit"],
    enabled: Boolean(userToAudit),
    queryFn: async () => (await apiRequest<AuditRecord[]>(`/admin/users/${userToAudit!.id}/audit`, { token: accessToken })).data
  });

  const updateOrganization = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest("/admin/organization", { method: "PATCH", token: accessToken, body }),
    onSuccess: () => {
      toast.success("Organization settings updated.");
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (error: Error) => toast.error(error.message)
  });
  const inviteUser = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest("/admin/invitations", { method: "POST", token: accessToken, body }),
    onSuccess: () => {
      toast.success("Invitation sent.");
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (error: Error) => toast.error(error.message)
  });
  const updateUser = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: Record<string, unknown> }) => apiRequest(`/admin/users/${id}`, { method: "PATCH", token: accessToken, body }),
    onSuccess: () => {
      setUserToEdit(null);
      queryClient.invalidateQueries({ queryKey: ["admin"] });
      toast.success("User updated.");
    },
    onError: (error: Error) => toast.error(error.message)
  });
  const suspendUser = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => apiRequest(`/admin/users/${id}/suspend`, { method: "POST", token: accessToken, body: { reason } }),
    onSuccess: () => {
      setUserToSuspend(null);
      queryClient.invalidateQueries({ queryKey: ["admin"] });
      toast.success("User suspended.");
    },
    onError: (error: Error) => toast.error(error.message)
  });
  const reactivateUser = useMutation({
    mutationFn: async (id: string) => apiRequest(`/admin/users/${id}/reactivate`, { method: "POST", token: accessToken }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin"] });
      toast.success("User reactivated.");
    },
    onError: (error: Error) => toast.error(error.message)
  });
  const deleteUser = useMutation({
    mutationFn: async (id: string) => apiRequest(`/admin/users/${id}`, { method: "DELETE", token: accessToken }),
    onSuccess: () => {
      setUserToDelete(null);
      queryClient.invalidateQueries({ queryKey: ["admin"] });
      toast.success("User deleted.");
    },
    onError: (error: Error) => toast.error(error.message)
  });
  const restoreUser = useMutation({
    mutationFn: async (id: string) => apiRequest(`/admin/users/${id}/restore`, { method: "POST", token: accessToken }),
    onSuccess: () => {
      setUserToRestore(null);
      queryClient.invalidateQueries({ queryKey: ["admin"] });
      toast.success("User restored.");
    },
    onError: (error: Error) => toast.error(error.message)
  });
  const bulkUserAction = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest("/admin/users/bulk", { method: "POST", token: accessToken, body }),
    onSuccess: () => {
      setSelectedUserIds([]);
      queryClient.invalidateQueries({ queryKey: ["admin"] });
      toast.success("Bulk action completed.");
    },
    onError: (error: Error) => toast.error(error.message)
  });
  const resendInvitation = useMutation({
    mutationFn: async (id: string) => apiRequest(`/admin/invitations/${id}/resend`, { method: "POST", token: accessToken }),
    onSuccess: () => {
      toast.success("Invitation resent.");
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (error: Error) => toast.error(error.message)
  });
  const revokeInvitation = useMutation({
    mutationFn: async (id: string) => apiRequest(`/admin/invitations/${id}/revoke`, { method: "POST", token: accessToken }),
    onSuccess: () => {
      toast.success("Invitation revoked.");
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (error: Error) => toast.error(error.message)
  });
  const createExport = useMutation({
    mutationFn: async () => (await apiRequest<{ id: string }>("/admin/exports", { method: "POST", token: accessToken, body: { scope: "tenant_core" } })).data,
    onSuccess: async (exported) => {
      queryClient.invalidateQueries({ queryKey: ["admin"] });
      await downloadApiFile(`/admin/exports/${exported.id}/download`, accessToken);
      toast.success("Data export completed and downloaded.");
    },
    onError: (error: Error) => toast.error(error.message)
  });
  const uploadFile = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest("/files", { method: "POST", token: accessToken, body }),
    onSuccess: () => {
      toast.success("File uploaded.");
      queryClient.invalidateQueries({ queryKey: ["files"] });
    },
    onError: (error: Error) => toast.error(error.message)
  });
  const changeSubscription = useMutation({
    mutationFn: async (body: Record<string, unknown>) => (await apiRequest<{ checkoutUrl: string }>("/billing/checkout", { method: "POST", token: accessToken, body })).data,
    onSuccess: ({ checkoutUrl }) => {
      setPlanToChange(null);
      toast.success("Secure checkout created.");
      window.location.assign(checkoutUrl);
    },
    onError: (error: Error) => toast.error(error.message)
  });
  const openBillingPortal = useMutation({
    mutationFn: async () => (await apiRequest<{ url: string }>("/billing/portal", { method: "POST", token: accessToken })).data,
    onSuccess: ({ url }) => window.location.assign(url),
    onError: (error: Error) => toast.error(error.message)
  });
  const createRole = useMutation({
    mutationFn: async (body: Record<string, unknown>) => apiRequest("/admin/roles", { method: "POST", token: accessToken, body }),
    onSuccess: () => {
      toast.success("Role created.");
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (error: Error) => toast.error(error.message)
  });
  const updateRole = useMutation({
    mutationFn: async ({ id, permissions }: { id: string; permissions: string[] }) => apiRequest(`/admin/roles/${id}`, { method: "PATCH", token: accessToken, body: { permissions } }),
    onSuccess: () => {
      toast.success("Role permissions updated.");
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (error: Error) => toast.error(error.message)
  });
  const deleteRole = useMutation({
    mutationFn: async (id: string) => apiRequest(`/admin/roles/${id}`, { method: "DELETE", token: accessToken }),
    onSuccess: () => {
      setRoleToDelete(null);
      toast.success("Role deleted.");
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (error: Error) => toast.error(error.message)
  });
  const revokeSession = useMutation({
    mutationFn: async (id: string) => apiRequest(`/admin/sessions/${id}/revoke`, { method: "POST", token: accessToken }),
    onSuccess: () => {
      toast.success("Session revoked.");
      queryClient.invalidateQueries({ queryKey: ["admin"] });
    },
    onError: (error: Error) => toast.error(error.message)
  });
  const updateSupportTicket = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => apiRequest(`/admin/support-tickets/${id}`, { method: "PATCH", token: accessToken, body: { status } }),
    onSuccess: () => {
      toast.success("Support ticket updated.");
      queryClient.invalidateQueries({ queryKey: ["admin", "overview"] });
    },
    onError: (error: Error) => toast.error(error.message)
  });
  const setupMfa = useMutation({
    mutationFn: async () => (await apiRequest<{ factorId: string; qrCodeDataUrl: string; secret: string }>("/security/mfa/setup", { method: "POST", token: accessToken })).data,
    onSuccess: (data) => setMfaSetup(data),
    onError: (error: Error) => toast.error(error.message)
  });
  const registerPasskey = useMutation({
    mutationFn: async () => {
      const challenge = await apiRequest<{ challengeId: string; options: PublicKeyCredentialCreationOptionsJSON }>("/security/passkeys/options", { method: "POST", token: accessToken });
      const response = await startRegistration({ optionsJSON: challenge.data.options });
      return apiRequest("/security/passkeys/verify", {
        method: "POST",
        token: accessToken,
        body: { challengeId: challenge.data.challengeId, response, deviceName: navigator.userAgent.slice(0, 80) }
      });
    },
    onSuccess: () => {
      toast.success("Passkey registered.");
      queryClient.invalidateQueries({ queryKey: ["security"] });
    },
    onError: (error: Error) => toast.error(error.message)
  });
  const enableMfa = useMutation({
    mutationFn: async (body: Record<string, unknown>) => (await apiRequest<{ recoveryCodes: string[] }>("/security/mfa/enable", { method: "POST", token: accessToken, body })).data,
    onSuccess: (data) => {
      setRecoveryCodes(data.recoveryCodes);
      setMfaSetup(null);
      queryClient.invalidateQueries({ queryKey: ["security"] });
      toast.success("Multi-factor authentication enabled.");
    },
    onError: (error: Error) => toast.error(error.message)
  });

  function onUpdateOrganization(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateOrganization.mutate(formToJson(event.currentTarget));
  }

  function onInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    inviteUser.mutate(formToJson(event.currentTarget));
    event.currentTarget.reset();
  }

  function onUpdateUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!userToEdit) return;
    const data = new FormData(event.currentTarget);
    updateUser.mutate({
      id: userToEdit.id,
      body: {
        name: data.get("name"),
        email: data.get("email"),
        phone: data.get("phone"),
        roleNames: data.getAll("roleNames").map(String)
      }
    });
  }

  function onSuspendUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!userToSuspend) return;
    const reason = String(new FormData(event.currentTarget).get("reason") ?? "");
    suspendUser.mutate({ id: userToSuspend.id, reason });
  }

  function updateRoleDraft(roleId: string, permissions: string[]) {
    setRoleDrafts((current) => ({ ...current, [roleId]: [...new Set(permissions)].sort() }));
  }

  function permissionsForRole(role: AdminOverview["roles"][number]) {
    return roleDrafts[role.id] ?? role.permissions;
  }

  function saveRole(role: AdminOverview["roles"][number]) {
    updateRole.mutate({ id: role.id, permissions: permissionsForRole(role) });
  }

  function setUserSelection(userId: string, checked: boolean) {
    setSelectedUserIds((current) => checked ? [...new Set([...current, userId])] : current.filter((id) => id !== userId));
  }

  function runBulkAction(action: "suspend" | "reactivate" | "delete" | "restore") {
    const reason = action === "suspend" ? window.prompt("Suspension reason") ?? "" : undefined;
    bulkUserAction.mutate({ action, userIds: selectedUserIds, reason });
  }

  async function onUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    if (!(file instanceof File) || !file.size) return;
    uploadFile.mutate({
      type: data.get("type"),
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      contentBase64: await fileToBase64(file)
    });
    form.reset();
  }

  function onCreateRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    createRole.mutate({
      name: data.get("name"),
      permissions: roleTemplates[roleTemplate] ?? roleTemplates.Manager
    });
    event.currentTarget.reset();
  }

  function onEnableMfa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (!mfaSetup) return;
    enableMfa.mutate({ factorId: mfaSetup.factorId, code: data.get("code") });
  }

  if (overview.isLoading || files.isLoading || metrics.isLoading || billing.isLoading || security.isLoading || adminUsers.isLoading) return <LoadingPanel label="Loading administration" />;
  if (overview.isError) return <ErrorPanel error={overview.error} title="Administration could not load" />;
  if (files.isError) return <ErrorPanel error={files.error} title="Files could not load" />;
  if (metrics.isError) return <ErrorPanel error={metrics.error} title="Metrics could not load" />;
  if (billing.isError) return <ErrorPanel error={billing.error} title="Billing could not load" />;
  if (security.isError) return <ErrorPanel error={security.error} title="Security profile could not load" />;
  if (adminUsers.isError) return <ErrorPanel error={adminUsers.error} title="Users could not load" />;

  const data = overview.data;
  const telemetry = metrics.data;
  const canUseAdmin = user?.roles.includes("ADMIN");
  const activeBillingInterval = selectedBillingInterval ?? billing.data?.subscription?.billingInterval ?? "monthly";

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Administration"
        description="Tenant settings, security controls, subscriptions, exports, and file governance."
        action={<button className="btn-primary" type="button" disabled={createExport.isPending} onClick={() => createExport.mutate()}><Download size={16} />Export data</button>}
      />
      {!canUseAdmin ? <ErrorPanel title="Admin access required" error={new Error("Only administrators can manage this area.")} /> : null}
      <MutationError error={createExport.error} />

      <section className="grid gap-4 md:grid-cols-4">
        <article className="panel p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Users</p>
          <p className="mt-2 text-2xl font-semibold text-slate-950">{data?.organization._count.users}</p>
        </article>
        <article className="panel p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Customers</p>
          <p className="mt-2 text-2xl font-semibold text-slate-950">{data?.organization._count.customers}</p>
        </article>
        <article className="panel p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Subscription</p>
          <p className="mt-2 text-lg font-semibold text-slate-950">{data?.subscription?.plan.name ?? "Unassigned"}</p>
          <p className="text-xs text-slate-500">{billing.data?.subscription ? `${planMoney(billingPrice(billing.data.subscription.plan, billing.data.subscription.billingInterval), billing.data.subscription.plan)} ${billing.data.subscription.billingInterval}` : "No plan"}</p>
        </article>
        <article className="panel p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">AI usage</p>
          <p className="mt-2 text-2xl font-semibold text-slate-950">{formatNumber(data?.aiUsage.totalTokens)}</p>
          <p className="text-xs text-slate-500">{data?.aiUsage.requests ?? 0} requests</p>
        </article>
      </section>

      <section className="panel p-5">
        <div className="mb-4 flex items-center gap-2">
          <Activity size={18} className="text-blue-600" />
          <h2 className="text-base font-semibold text-slate-950">System Telemetry</h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-md border border-slate-200 p-3">
            <p className="text-xs font-semibold uppercase text-slate-500">Database</p>
            <p className="mt-1 text-sm font-semibold text-slate-950">{telemetry?.database.status ?? "unknown"}</p>
          </div>
          <div className="rounded-md border border-slate-200 p-3">
            <p className="text-xs font-semibold uppercase text-slate-500">Requests</p>
            <p className="mt-1 text-sm font-semibold text-slate-950">{formatNumber(telemetry?.requests.total)}</p>
          </div>
          <div className="rounded-md border border-slate-200 p-3">
            <p className="text-xs font-semibold uppercase text-slate-500">Error rate</p>
            <p className="mt-1 text-sm font-semibold text-slate-950">{((telemetry?.requests.errorRate ?? 0) * 100).toFixed(2)}%</p>
          </div>
          <div className="rounded-md border border-slate-200 p-3">
            <p className="text-xs font-semibold uppercase text-slate-500">P95 latency</p>
            <p className="mt-1 text-sm font-semibold text-slate-950">{telemetry?.requests.p95DurationMs ?? 0} ms</p>
          </div>
          <div className="rounded-md border border-slate-200 p-3">
            <p className="text-xs font-semibold uppercase text-slate-500">Heap used</p>
            <p className="mt-1 text-sm font-semibold text-slate-950">{formatNumber(Math.round((telemetry?.memory.heapUsed ?? 0) / 1024 / 1024))} MB</p>
          </div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="panel p-5">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <CreditCard size={18} className="text-blue-600" />
            <h2 className="text-base font-semibold text-slate-950">Billing</h2>
            {billing.data?.subscription ? <StatusBadge value={billing.data.subscription.status} /> : null}
            {billing.data?.subscription?.externalCustomerId ? <button className="btn-secondary ms-auto" type="button" disabled={openBillingPortal.isPending} onClick={() => openBillingPortal.mutate()}>Manage Subscription</button> : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <div className="rounded-md border border-slate-200 p-3">
              <p className="text-xs font-semibold uppercase text-slate-500">Provider</p>
              <p className="mt-1 text-sm font-semibold text-slate-950">{billing.data?.provider}</p>
            </div>
            <div className="rounded-md border border-slate-200 p-3">
              <p className="text-xs font-semibold uppercase text-slate-500">Revenue</p>
              <p className="mt-1 text-sm font-semibold text-slate-950">{formatMoney(billing.data?.metrics.revenue, data?.organization.currency)}</p>
            </div>
            <div className="rounded-md border border-slate-200 p-3">
              <p className="text-xs font-semibold uppercase text-slate-500">Invoices</p>
              <p className="mt-1 text-sm font-semibold text-slate-950">{formatNumber(billing.data?.metrics.invoiceCount)}</p>
            </div>
            <div className="rounded-md border border-slate-200 p-3">
              <p className="text-xs font-semibold uppercase text-slate-500">Failures</p>
              <p className="mt-1 text-sm font-semibold text-slate-950">{formatNumber(billing.data?.metrics.failedPayments)}</p>
            </div>
            <div className="rounded-md border border-slate-200 p-3">
              <p className="text-xs font-semibold uppercase text-slate-500">Next renewal</p>
              <p className="mt-1 text-sm font-semibold text-slate-950">{billing.data?.subscription ? formatDate(billing.data.subscription.currentPeriodEnd) : "Not scheduled"}</p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-y border-slate-200 py-4">
            <div>
              <p className="text-sm font-semibold text-slate-950">Billing interval</p>
              <p className="text-xs text-slate-500">Choose a term to compare prices before checkout.</p>
            </div>
            <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-1" role="group" aria-label="Billing interval">
              {billingIntervals.map((option) => (
                <button
                  key={option.value}
                  className={activeBillingInterval === option.value ? "rounded px-3 py-2 text-xs font-semibold text-white bg-slate-950" : "rounded px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-white"}
                  type="button"
                  aria-pressed={activeBillingInterval === option.value}
                  onClick={() => setSelectedBillingInterval(option.value)}
                >
                  {option.shortLabel}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {billing.data?.plans.map((plan) => {
              const selectedPrice = billingPrice(plan, activeBillingInterval);
              const monthlyPrice = monthlyEquivalent(plan, activeBillingInterval);
              const savings = savingsPercentage(plan, activeBillingInterval);
              const isCurrent = billing.data?.subscription?.status === "ACTIVE" && billing.data.subscription.plan.code === plan.code && billing.data.subscription.billingInterval === activeBillingInterval;
              return (
                <div key={plan.id} className={isCurrent ? "rounded-md border border-blue-300 bg-blue-50/40 p-3" : "rounded-md border border-slate-200 p-3"}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-950">{plan.name}</p>
                    {savings > 0 ? <span className="rounded bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700">Save {savings}%</span> : null}
                  </div>
                  <p className="mt-3 text-xl font-semibold text-slate-950">{planMoney(selectedPrice, plan)}</p>
                  <p className="text-xs text-slate-500">{billingIntervals.find((option) => option.value === activeBillingInterval)?.label} billing</p>
                  <p className="mt-2 text-xs text-slate-600">{planMoney(monthlyPrice, plan)}/month equivalent</p>
                  <p className="mt-1 text-xs text-slate-500">{plan.maxUsers} users, {formatNumber(plan.maxAiCredits)} AI credits</p>
                  <button className="btn-secondary mt-3 w-full" type="button" disabled={changeSubscription.isPending || openBillingPortal.isPending || isCurrent} onClick={() => setPlanToChange({ plan, interval: activeBillingInterval })}>
                    {isCurrent ? "Current subscription" : billing.data?.subscription?.externalCustomerId ? "Manage in Stripe" : "Choose subscription"}
                  </button>
                </div>
              );
            })}
          </div>
          <MutationError error={changeSubscription.error ?? openBillingPortal.error} />
        </div>

        <div className="panel p-5">
          <div className="mb-4 flex items-center gap-2">
            <Lock size={18} className="text-blue-600" />
            <h2 className="text-base font-semibold text-slate-950">Enterprise Security</h2>
          </div>
          <div className="space-y-3">
            <div className="rounded-md border border-slate-200 p-3">
              <p className="text-sm font-semibold text-slate-950">MFA</p>
              <p className="text-xs text-slate-500">{security.data?.mfaFactors.filter((factor) => factor.status === "ACTIVE").length ?? 0} active factors, {security.data?.recoveryCodesRemaining ?? 0} recovery codes</p>
              <button className="btn-secondary mt-3" type="button" disabled={setupMfa.isPending} onClick={() => setupMfa.mutate()}>Set up authenticator</button>
            </div>
            <div className="rounded-md border border-slate-200 p-3">
              <p className="text-sm font-semibold text-slate-950">Passkeys</p>
              <p className="text-xs text-slate-500">{security.data?.passkeys.length ?? 0} registered passkeys. Passkeys use verified WebAuthn challenges and device biometrics or security keys.</p>
              <button className="btn-secondary mt-3" type="button" disabled={registerPasskey.isPending} onClick={() => registerPasskey.mutate()}>{registerPasskey.isPending ? "Waiting for device..." : "Register passkey"}</button>
            </div>
            {mfaSetup ? (
              <form className="rounded-md border border-blue-100 bg-blue-50 p-3" onSubmit={onEnableMfa}>
                <img src={mfaSetup.qrCodeDataUrl} alt="MFA QR code" className="mb-3 h-32 w-32 rounded-md bg-white p-1" />
                <p className="mb-2 break-all text-xs text-slate-600">{mfaSetup.secret}</p>
                <input className="field" name="code" inputMode="numeric" placeholder="6-digit code" aria-label="MFA code" required />
                <button className="btn-primary mt-3" disabled={enableMfa.isPending}>Enable MFA</button>
              </form>
            ) : null}
            {recoveryCodes.length ? (
              <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-sm font-semibold text-emerald-950">Recovery codes</p>
                <p className="mt-1 text-xs leading-5 text-emerald-900">{recoveryCodes.join(", ")}</p>
              </div>
            ) : null}
            <MutationError error={setupMfa.error ?? enableMfa.error ?? registerPasskey.error} />
          </div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
        <form className="panel p-5" onSubmit={onUpdateOrganization}>
          <div className="mb-4 flex items-center gap-2">
            <Building2 size={18} className="text-blue-600" />
            <h2 className="text-base font-semibold text-slate-950">Organization Settings</h2>
          </div>
          <div className="grid gap-3">
            <input className="field" name="name" defaultValue={data?.organization.name} aria-label="Organization name" />
            <div className="grid gap-3 sm:grid-cols-2">
              <input className="field" name="currency" defaultValue={data?.organization.currency} aria-label="Currency" maxLength={3} />
              <input className="field" name="taxRate" type="number" min="0" max="1" step="0.0001" defaultValue={data?.organization.taxRate} aria-label="Tax rate" />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input className="field" name="timezone" defaultValue={data?.organization.timezone} aria-label="Timezone" />
              <input className="field" name="locale" defaultValue={data?.organization.locale} aria-label="Locale" />
            </div>
            <MutationError error={updateOrganization.error} />
            <button className="btn-primary" disabled={updateOrganization.isPending}>Save settings</button>
          </div>
        </form>

        <div className="panel p-5">
          <div className="mb-4 flex items-center gap-2">
            <Users size={18} className="text-blue-600" />
            <h2 className="text-base font-semibold text-slate-950">User Management</h2>
          </div>
          <div className="mb-4 grid gap-3 md:grid-cols-[1fr_auto_auto_auto]">
            <label className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 text-slate-400" size={16} />
              <input className="field h-9 pl-9" placeholder="Search users" aria-label="Search users" value={userFilters.search} onChange={(event) => setUserFilters((current) => ({ ...current, page: 1, search: event.target.value }))} />
            </label>
            <select className="field h-9" aria-label="Filter users by status" value={userFilters.status} onChange={(event) => setUserFilters((current) => ({ ...current, page: 1, status: event.target.value as UserFilters["status"] }))}>
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
              <option value="deleted">Deleted</option>
            </select>
            <select className="field h-9" aria-label="Filter users by role" value={userFilters.role} onChange={(event) => setUserFilters((current) => ({ ...current, page: 1, role: event.target.value }))}>
              <option value="">All roles</option>
              {data?.roles.map((role) => <option key={role.id} value={role.name}>{role.name}</option>)}
            </select>
            <select className="field h-9" aria-label="Sort users" value={`${userFilters.sortBy}:${userFilters.sortDir}`} onChange={(event) => {
              const [sortBy, sortDir] = event.target.value.split(":");
              setUserFilters((current) => ({ ...current, sortBy: sortBy as UserFilters["sortBy"], sortDir: sortDir as UserFilters["sortDir"] }));
            }}>
              <option value="createdAt:desc">Newest</option>
              <option value="name:asc">Name A-Z</option>
              <option value="email:asc">Email A-Z</option>
              <option value="lastLoginAt:desc">Last login</option>
              <option value="status:asc">Status</option>
            </select>
          </div>
          {selectedUserIds.length ? (
            <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-blue-100 bg-blue-50 p-3 text-sm">
              <span className="font-semibold text-blue-950">{selectedUserIds.length} selected</span>
              <button className="btn-secondary h-8" type="button" disabled={bulkUserAction.isPending} onClick={() => runBulkAction("suspend")}>Suspend</button>
              <button className="btn-secondary h-8" type="button" disabled={bulkUserAction.isPending} onClick={() => runBulkAction("reactivate")}>Reactivate</button>
              <button className="btn-secondary h-8" type="button" disabled={bulkUserAction.isPending} onClick={() => runBulkAction("restore")}>Restore</button>
              <button className="btn-danger h-8" type="button" disabled={bulkUserAction.isPending} onClick={() => runBulkAction("delete")}>Delete</button>
              <button className="btn-secondary h-8" type="button" onClick={() => setSelectedUserIds([])}>Clear</button>
            </div>
          ) : null}
          <MutationError error={updateUser.error ?? suspendUser.error ?? reactivateUser.error ?? deleteUser.error ?? restoreUser.error ?? bulkUserAction.error} />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-3 pr-3"><input type="checkbox" aria-label="Select all users" checked={Boolean(adminUsers.data?.items.length) && adminUsers.data?.items.every((member) => selectedUserIds.includes(member.id))} onChange={(event) => setSelectedUserIds(event.target.checked ? adminUsers.data?.items.map((member) => member.id) ?? [] : [])} /></th>
                  <th className="py-3 pr-3">User</th>
                  <th className="py-3 pr-3">Status</th>
                  <th className="py-3 pr-3">Roles</th>
                  <th className="py-3 pr-3">Last login</th>
                  <th className="py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {adminUsers.data?.items.map((member) => (
                  <tr key={member.id}>
                    <td className="py-3 pr-3"><input type="checkbox" aria-label={`Select ${member.email}`} checked={selectedUserIds.includes(member.id)} onChange={(event) => setUserSelection(member.id, event.target.checked)} /></td>
                    <td className="py-3 pr-3">
                      <p className="font-medium text-slate-950">{member.name}</p>
                      <p className="text-xs text-slate-500">{member.email}</p>
                      {member.suspensionReason ? <p className="mt-1 text-xs text-amber-700">Suspended {formatDate(member.suspendedAt)}: {member.suspensionReason}</p> : null}
                    </td>
                    <td className="py-3 pr-3"><StatusBadge value={member.status} /></td>
                    <td className="py-3 pr-3 text-slate-500">{member.roles.join(", ")}</td>
                    <td className="py-3 pr-3 text-slate-500">{formatDate(member.lastLoginAt)}</td>
                    <td className="py-3">
                      <div className="flex justify-end gap-2">
                        <button className="icon-button" type="button" aria-label={`Edit ${member.email}`} onClick={() => setUserToEdit(member)}><Edit3 size={15} /></button>
                        <button className="icon-button" type="button" aria-label={`Audit ${member.email}`} onClick={() => setUserToAudit(member)}><UserCog size={15} /></button>
                        {member.status === "ACTIVE" || member.status === "INACTIVE" ? <button className="icon-button text-amber-700" type="button" aria-label={`Suspend ${member.email}`} onClick={() => setUserToSuspend(member)}><Ban size={15} /></button> : null}
                        {member.status === "SUSPENDED" ? <button className="icon-button text-emerald-700" type="button" aria-label={`Reactivate ${member.email}`} onClick={() => reactivateUser.mutate(member.id)}><RotateCcw size={15} /></button> : null}
                        {member.status !== "DELETED" ? <button className="icon-button text-rose-700" type="button" aria-label={`Delete ${member.email}`} onClick={() => setUserToDelete(member)}><Trash2 size={15} /></button> : <button className="icon-button text-emerald-700" type="button" aria-label={`Restore ${member.email}`} onClick={() => setUserToRestore(member)}><Undo2 size={15} /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!adminUsers.data?.items.length ? <EmptyState title="No users found" description="Adjust filters or invite a teammate." /> : null}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="text-slate-500">Page {adminUsers.data?.page ?? 1} of {adminUsers.data?.pageCount || 1} - {formatNumber(adminUsers.data?.total)} users</span>
            <div className="flex gap-2">
              <button className="btn-secondary h-8" type="button" disabled={(adminUsers.data?.page ?? 1) <= 1} onClick={() => setUserFilters((current) => ({ ...current, page: Math.max(1, current.page - 1) }))}>Previous</button>
              <button className="btn-secondary h-8" type="button" disabled={(adminUsers.data?.page ?? 1) >= (adminUsers.data?.pageCount || 1)} onClick={() => setUserFilters((current) => ({ ...current, page: current.page + 1 }))}>Next</button>
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-3">
        <form className="panel p-5" onSubmit={onInvite}>
          <div className="mb-4 flex items-center gap-2">
            <UserPlus size={18} className="text-blue-600" />
            <h2 className="text-base font-semibold text-slate-950">Invite User</h2>
          </div>
          <div className="grid gap-3">
            <input className="field" name="email" type="email" placeholder="Email" aria-label="Invite email" required />
            <select className="field" name="roleName" defaultValue="EMPLOYEE" aria-label="Invite role">
              <option value="EMPLOYEE">Employee</option>
              <option value="MANAGER">Manager</option>
              <option value="ADMIN">Admin</option>
            </select>
            <MutationError error={inviteUser.error} />
            <button className="btn-primary" disabled={inviteUser.isPending}>Send invitation</button>
          </div>
        </form>

        <form className="panel p-5" onSubmit={onUpload}>
          <div className="mb-4 flex items-center gap-2">
            <FileUp size={18} className="text-blue-600" />
            <h2 className="text-base font-semibold text-slate-950">Secure Upload</h2>
          </div>
          <div className="grid gap-3">
            <select className="field" name="type" defaultValue="ATTACHMENT" aria-label="File type">
              <option value="RECEIPT">Receipt</option>
              <option value="PRODUCT_IMAGE">Product image</option>
              <option value="EMPLOYEE_DOCUMENT">Employee document</option>
              <option value="ATTACHMENT">Attachment</option>
              <option value="REPORT_EXPORT">Report export</option>
            </select>
            <input className="field h-auto py-2" name="file" type="file" aria-label="Upload file" required />
            <MutationError error={uploadFile.error} />
            <button className="btn-primary" disabled={uploadFile.isPending}>Upload file</button>
          </div>
        </form>

        <div className="panel p-5">
          <div className="mb-4 flex items-center gap-2">
            <ShieldCheck size={18} className="text-emerald-600" />
            <h2 className="text-base font-semibold text-slate-950">Roles</h2>
          </div>
          <div className="space-y-3">
            {data?.roles.map((role) => (
              <div key={role.id} className="rounded-md border border-slate-200 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-950">{role.name}</p>
                  <div className="flex gap-2">
                    <button className="btn-secondary h-8" type="button" onClick={() => updateRoleDraft(role.id, ["*"])}>Select all</button>
                    <button className="btn-secondary h-8" type="button" disabled={updateRole.isPending} onClick={() => saveRole(role)}>Save</button>
                    {!["ADMIN", "MANAGER", "EMPLOYEE"].includes(role.name) ? (
                      <button className="icon-button text-rose-600" type="button" aria-label={`Delete ${role.name}`} onClick={() => setRoleToDelete(role)}><Trash2 size={15} /></button>
                    ) : null}
                  </div>
                </div>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[48rem] text-left text-xs">
                    <thead className="border-b border-slate-200 uppercase text-slate-500">
                      <tr>
                        <th className="py-2 pr-2">Module</th>
                        {permissionActions.map((action) => <th key={action.label} className="py-2 px-2 text-center">{action.label}</th>)}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {permissionModules.map((module) => (
                        <tr key={module.resource}>
                          <td className="py-2 pr-2 font-medium text-slate-800">{module.label}</td>
                          {permissionActions.map((action) => {
                            const currentPermissions = permissionsForRole(role);
                            return (
                              <td key={`${module.resource}-${action.label}`} className="py-2 px-2 text-center">
                                <input
                                  type="checkbox"
                                  aria-label={`${role.name} ${module.label} ${action.label}`}
                                  checked={hasMatrixPermission(currentPermissions, module.resource, action.suffix)}
                                  onChange={(event) => updateRoleDraft(role.id, toggleMatrixPermission(currentPermissions, module.resource, action.suffix, event.target.checked))}
                                />
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-xs text-slate-500">{permissionsForRole(role).includes("*") ? "Full access" : `${permissionsForRole(role).length} effective permissions selected`}</p>
              </div>
            ))}
          </div>
          <form className="mt-4 rounded-md border border-slate-200 p-3" onSubmit={onCreateRole}>
            <input className="field" name="name" placeholder="CUSTOM_ROLE" aria-label="Role name" required />
            <select className="field mt-2" aria-label="Role template" value={roleTemplate} onChange={(event) => setRoleTemplate(event.target.value)}>
              {Object.keys(roleTemplates).map((template) => <option key={template} value={template}>{template} template</option>)}
            </select>
            <p className="mt-2 text-xs text-slate-500">New roles start from a template, then you can tune them in the permission matrix.</p>
            <MutationError error={createRole.error ?? updateRole.error} />
            <button className="btn-primary mt-3" disabled={createRole.isPending}>Create role</button>
          </form>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="panel p-5">
          <div className="mb-4 flex items-center gap-2">
            <KeyRound size={18} className="text-blue-600" />
            <h2 className="text-base font-semibold text-slate-950">Active Sessions</h2>
          </div>
          <div className="space-y-2">
            {data?.sessions.length ? data.sessions.map((session) => (
              <div key={session.id} className="flex items-center justify-between gap-3 rounded-md border border-slate-200 p-3">
                <div>
                  <p className="text-sm font-semibold text-slate-950">{session.user.name}</p>
                  <p className="text-xs text-slate-500">{session.deviceName ?? "Unknown device"} - {session.ipAddress ?? "Unknown IP"}</p>
                </div>
                <StatusBadge value={session.revokedAt ? "REVOKED" : "ACTIVE"} />
                {!session.revokedAt ? <button className="btn-secondary" type="button" disabled={revokeSession.isPending} onClick={() => revokeSession.mutate(session.id)}>Revoke</button> : null}
              </div>
            )) : <EmptyState title="No sessions" description="User sessions will appear after login." />}
          </div>
        </div>

        <div className="panel p-5">
          <h2 className="mb-4 text-base font-semibold text-slate-950">Audit Log</h2>
          <div className="space-y-2">
            {data?.auditLogs.length ? data.auditLogs.map((log) => (
              <div key={log.id} className="rounded-md border border-slate-200 p-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-slate-950">{log.action}</p>
                  <StatusBadge value={log.status} />
                </div>
                <p className="mt-1 text-xs text-slate-500">{log.entityType ?? "System"} - {formatDate(log.createdAt)}</p>
              </div>
            )) : <EmptyState title="No audit records" description="Sensitive actions will appear here." />}
          </div>
        </div>
      </section>

      <section className="panel p-5">
        <h2 className="mb-4 text-base font-semibold text-slate-950">Invitation Management</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr><th className="py-3 pr-3">Email</th><th className="py-3 pr-3">Role</th><th className="py-3 pr-3">Status</th><th className="py-3 pr-3">Expires</th><th className="py-3 text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data?.invitations.map((invitation) => (
                <tr key={invitation.id}>
                  <td className="py-3 pr-3 font-medium text-slate-950">{invitation.email}</td>
                  <td className="py-3 pr-3 text-slate-500">{invitation.roleName}</td>
                  <td className="py-3 pr-3"><StatusBadge value={invitation.status} /></td>
                  <td className="py-3 pr-3 text-slate-500">{formatDate(invitation.expiresAt)}</td>
                  <td className="py-3 text-right">
                    {invitation.status === "PENDING" ? <div className="flex justify-end gap-2">
                      <button className="icon-button" type="button" aria-label={`Resend invitation to ${invitation.email}`} onClick={() => resendInvitation.mutate(invitation.id)}><RotateCcw size={15} /></button>
                      <button className="icon-button text-rose-600" type="button" aria-label={`Revoke invitation to ${invitation.email}`} onClick={() => revokeInvitation.mutate(invitation.id)}><Trash2 size={15} /></button>
                    </div> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!data?.invitations.length ? <EmptyState title="No invitations" description="New invitations and their status will appear here." /> : null}
      </section>

      <section className="panel p-5">
        <h2 className="mb-4 text-base font-semibold text-slate-950">Data Exports</h2>
        <div className="space-y-2">
          {data?.dataExports.length ? data.dataExports.map((exported) => (
            <div key={exported.id} className="flex items-center justify-between gap-3 rounded-md border border-slate-200 p-3">
              <div><p className="text-sm font-semibold text-slate-950">{exported.scope}</p><p className="text-xs text-slate-500">{formatDate(exported.completedAt ?? exported.createdAt)}</p></div>
              <div className="flex items-center gap-2"><StatusBadge value={exported.status} />{exported.status === "COMPLETED" ? <button className="icon-button" type="button" aria-label="Download export" onClick={() => downloadApiFile(`/admin/exports/${exported.id}/download`, accessToken).then(() => toast.success("Export downloaded.")).catch((error: Error) => toast.error(error.message))}><Download size={15} /></button> : null}</div>
            </div>
          )) : <EmptyState title="No exports" description="Completed tenant exports will appear here." />}
        </div>
      </section>

      <section className="panel p-5">
        <h2 className="mb-4 text-base font-semibold text-slate-950">Support Requests</h2>
        <div className="space-y-2">
          {data?.supportTickets.length ? data.supportTickets.map((ticket) => (
            <article key={ticket.id} className="rounded-md border border-slate-200 p-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-950">{ticket.subject}</p>
                  <p className="text-xs text-slate-500">{ticket.name} - {ticket.email} - {ticket.category} - {formatDate(ticket.createdAt)}</p>
                </div>
                <select className="field w-auto min-w-36" aria-label={`Status for ${ticket.subject}`} value={ticket.status} disabled={updateSupportTicket.isPending} onChange={(event) => updateSupportTicket.mutate({ id: ticket.id, status: event.target.value })}>
                  <option value="OPEN">Open</option>
                  <option value="IN_PROGRESS">In progress</option>
                  <option value="RESOLVED">Resolved</option>
                  <option value="CLOSED">Closed</option>
                </select>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{ticket.message}</p>
            </article>
          )) : <EmptyState title="No support requests" description="Requests submitted for this organization will appear here." />}
        </div>
      </section>

      <section className="panel p-5">
        <h2 className="mb-4 text-base font-semibold text-slate-950">File Assets</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="py-3 pr-3">File</th>
                <th className="py-3 pr-3">Type</th>
                <th className="py-3 pr-3">Size</th>
                <th className="py-3 pr-3">Uploaded</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {files.data?.map((file) => (
                <tr key={file.id}>
                  <td className="py-3 pr-3 font-medium text-slate-950">{file.originalName}</td>
                  <td className="py-3 pr-3 text-slate-500">{file.type}</td>
                  <td className="py-3 pr-3 text-slate-500">{formatNumber(file.sizeBytes)} bytes</td>
                  <td className="py-3 pr-3 text-slate-500">{formatDate(file.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!files.data?.length ? <EmptyState title="No uploaded files" description="Receipts, product images, employee documents, and attachments will appear here." /> : null}
      </section>
      <ConfirmDialog
        open={Boolean(planToChange)}
        title="Confirm subscription change"
        description={billing.data?.subscription?.externalCustomerId ? "Stripe Billing Portal will show the exact proration and billing impact before you approve the change." : "Review the subscription term and price before continuing to secure checkout."}
        confirmLabel={billing.data?.subscription?.externalCustomerId ? "Open Stripe Portal" : "Confirm"}
        tone="primary"
        pending={changeSubscription.isPending || openBillingPortal.isPending}
        onCancel={() => setPlanToChange(null)}
        onConfirm={() => {
          if (!planToChange) return;
          if (billing.data?.subscription?.externalCustomerId) {
            setPlanToChange(null);
            openBillingPortal.mutate();
          } else {
            changeSubscription.mutate({ planCode: planToChange.plan.code, interval: planToChange.interval });
          }
        }}
      >
        {planToChange ? (
          <div className="space-y-3 rounded-md border border-slate-200 p-3 text-sm">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">Current</p>
                <p className="mt-1 font-semibold text-slate-950">{billing.data?.subscription?.plan.name ?? "No paid plan"}</p>
                <p className="text-xs text-slate-600">{billing.data?.subscription?.billingInterval ?? "Not active"}</p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">New subscription</p>
                <p className="mt-1 font-semibold text-slate-950">{planToChange.plan.name}</p>
                <p className="text-xs text-slate-600">{planToChange.interval}</p>
              </div>
            </div>
            <div className="border-t border-slate-200 pt-3">
              <p className="font-semibold text-slate-950">{planMoney(billingPrice(planToChange.plan, planToChange.interval), planToChange.plan)} total</p>
              <p className="mt-1 text-xs text-slate-600">{planMoney(monthlyEquivalent(planToChange.plan, planToChange.interval), planToChange.plan)}/month equivalent, up to {planToChange.plan.maxUsers} users.</p>
              <p className="mt-2 text-xs text-slate-500">Proration impact: {billing.data?.subscription?.externalCustomerId ? "calculated and previewed by Stripe before confirmation." : "none for the initial subscription checkout."}</p>
            </div>
          </div>
        ) : null}
      </ConfirmDialog>
      <ConfirmDialog
        open={Boolean(roleToDelete)}
        title="Delete custom role"
        description={`Delete ${roleToDelete?.name ?? "this role"}? This cannot be undone.`}
        confirmLabel="Delete role"
        pending={deleteRole.isPending}
        onCancel={() => setRoleToDelete(null)}
        onConfirm={() => roleToDelete && deleteRole.mutate(roleToDelete.id)}
      />
      <ConfirmDialog
        open={Boolean(userToSuspend)}
        title="Suspend user"
        description={`${userToSuspend?.email ?? "This user"} will lose access immediately and all active sessions will be revoked.`}
        confirmLabel="Suspend user"
        pending={suspendUser.isPending}
        onCancel={() => setUserToSuspend(null)}
        onConfirm={() => {
          const form = document.getElementById("suspend-user-form") as HTMLFormElement | null;
          form?.requestSubmit();
        }}
      >
        <form id="suspend-user-form" onSubmit={onSuspendUser}>
          <label className="block text-sm font-medium text-slate-700">
            Suspension reason
            <textarea className="field mt-1 min-h-24" name="reason" required minLength={5} placeholder="Explain why access is being suspended." />
          </label>
        </form>
      </ConfirmDialog>
      <ConfirmDialog
        open={Boolean(userToDelete)}
        title="Delete user"
        description={`${userToDelete?.email ?? "This user"} will be soft deleted and blocked from signing in. Their audit history remains available.`}
        confirmLabel="Delete user"
        pending={deleteUser.isPending}
        onCancel={() => setUserToDelete(null)}
        onConfirm={() => userToDelete && deleteUser.mutate(userToDelete.id)}
      />
      <ConfirmDialog
        open={Boolean(userToRestore)}
        title="Restore user"
        description={`${userToRestore?.email ?? "This user"} will be restored and reactivated.`}
        confirmLabel="Restore user"
        tone="primary"
        pending={restoreUser.isPending}
        onCancel={() => setUserToRestore(null)}
        onConfirm={() => userToRestore && restoreUser.mutate(userToRestore.id)}
      />
      {userToEdit ? (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/40 p-4" role="presentation" onMouseDown={() => setUserToEdit(null)}>
          <form className="w-full max-w-xl rounded-lg border border-slate-200 bg-white p-5 shadow-soft" role="dialog" aria-modal="true" aria-labelledby="edit-user-title" onMouseDown={(event) => event.stopPropagation()} onSubmit={onUpdateUser}>
            <h2 id="edit-user-title" className="text-lg font-semibold text-slate-950">Edit user</h2>
            <div className="mt-4 grid gap-3">
              <input className="field" name="name" defaultValue={userToEdit.name} aria-label="User name" required />
              <input className="field" name="email" type="email" defaultValue={userToEdit.email} aria-label="User email" required />
              <input className="field" name="phone" defaultValue={userToEdit.phone ?? ""} aria-label="User phone" placeholder="Phone" />
              <fieldset className="rounded-md border border-slate-200 p-3">
                <legend className="px-1 text-sm font-semibold text-slate-800">Roles</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {data?.roles.map((role) => (
                    <label key={role.id} className="flex items-center gap-2 text-sm text-slate-700">
                      <input type="checkbox" name="roleNames" value={role.name} defaultChecked={userToEdit.roles.includes(role.name)} />
                      {role.name}
                    </label>
                  ))}
                </div>
              </fieldset>
              <MutationError error={updateUser.error} />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button className="btn-secondary" type="button" onClick={() => setUserToEdit(null)}>Cancel</button>
              <button className="btn-primary" disabled={updateUser.isPending}>Save user</button>
            </div>
          </form>
        </div>
      ) : null}
      {userToAudit ? (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/40 p-4" role="presentation" onMouseDown={() => setUserToAudit(null)}>
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-5 shadow-soft" role="dialog" aria-modal="true" aria-labelledby="user-audit-title" onMouseDown={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="user-audit-title" className="text-lg font-semibold text-slate-950">User audit history</h2>
                <p className="text-sm text-slate-500">{userToAudit.email}</p>
              </div>
              <button className="btn-secondary h-8" type="button" onClick={() => setUserToAudit(null)}>Close</button>
            </div>
            <div className="mt-4 space-y-2">
              {userAudit.isLoading ? <LoadingPanel label="Loading audit history" /> : null}
              {userAudit.isError ? <ErrorPanel title="Audit history could not load" error={userAudit.error} /> : null}
              {userAudit.data?.map((record) => (
                <div key={record.id} className="rounded-md border border-slate-200 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-semibold text-slate-950">{record.action}</p>
                    <StatusBadge value={record.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{formatDate(record.createdAt)}</p>
                </div>
              ))}
              {userAudit.data && !userAudit.data.length ? <EmptyState title="No audit records" description="User lifecycle and security changes will appear here." /> : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
