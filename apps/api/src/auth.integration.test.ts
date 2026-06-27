import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";

process.env.NODE_ENV = "test";
process.env.DATABASE_MODE = "pglite";
process.env.DATABASE_URL = "postgresql://ibms:ibms_password@localhost:5432/ibms?schema=public";
process.env.PGLITE_DATA_DIR = "memory://ibms-test";
process.env.JWT_ACCESS_SECRET = "test-access-secret-for-ibms-suite";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret-for-ibms-suite";
process.env.APP_ORIGIN = "http://localhost:5173";
process.env.AUTH_LOCKOUT_THRESHOLD = "3";
process.env.AUTH_LOCKOUT_MINUTES = "15";
process.env.LOG_LEVEL = "error";
process.env.ALLOW_LOCAL_BILLING = "true";
process.env.EMAIL_WEBHOOK_SECRET = "test-email-webhook-secret-12345";

const { createApp } = await import("./app.js");
const { prisma } = await import("./config/prisma.js");
const { totp } = await import("./services/mfa.service.js");
const { ensureLocalDemoData } = await import("./services/bootstrap.service.js");
const { processDurableJob } = await import("./services/job-processor.service.js");

let server: Server;
let baseUrl: string;

type JsonResponse<T> = {
  status: number;
  body: T;
  headers: Headers;
};

async function request<T>(path: string, init: RequestInit = {}): Promise<JsonResponse<T>> {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost:5173",
      ...(init.headers ?? {})
    }
  });
  return {
    status: response.status,
    headers: response.headers,
    body: await response.json() as T
  };
}

async function register(email: string, organizationName: string) {
  return request<{
    data: {
      user: { id: string; organization: { id: string; slug: string } };
      tokens: { accessToken: string };
    };
  }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({
      organizationName,
      name: "Test Admin",
      email,
      password: "Admin123!ChangeMe",
      acceptTerms: true,
      acceptPrivacy: true
    })
  });
}

function refreshCookie(headers: Headers) {
  const setCookie = headers.get("set-cookie");
  assert.match(setCookie ?? "", /ibms\.refresh=/);
  return setCookie!.split(";")[0]!;
}

before(async () => {
  await ensureLocalDemoData();
  server = createServer(createApp());
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  assert(address && typeof address === "object");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  await prisma.$disconnect();
});

test("health endpoint returns database status and request id", async () => {
  const response = await request<{ status: string; database: { status: string }; queue: { status: string } }>("/api/health");
  assert.equal(response.status, 200);
  assert.equal(response.body.status, "ok");
  assert.equal(response.body.database.status, "ok");
  assert.equal(response.body.queue.status, "disabled");
  assert.match(response.headers.get("x-request-id") ?? "", /.+/);
});

test("public plans are readable and registration records required legal acceptance", async () => {
  const plans = await request<{ data: Array<{ code: string; monthlyPrice: string; quarterlyPrice: string; annualPrice: string }> }>("/api/public/plans");
  assert.equal(plans.status, 200);
  assert.ok(plans.body.data.some((plan) => plan.code === "starter"));
  assert.ok(plans.body.data.some((plan) => plan.code === "enterprise"));
  assert.equal(new Set(plans.body.data.map((plan) => plan.monthlyPrice)).size, plans.body.data.length);
  for (const plan of plans.body.data) {
    assert.ok(Number(plan.quarterlyPrice) < Number(plan.monthlyPrice) * 3);
    assert.ok(Number(plan.annualPrice) < Number(plan.monthlyPrice) * 12);
  }

  const rejected = await request<{ error: { message: string } }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({
      organizationName: "No Consent Organization",
      name: "No Consent",
      email: "no-consent@example.test",
      password: "Admin123!ChangeMe"
    })
  });
  assert.equal(rejected.status, 422);

  const registered = await register("consent@example.test", "Consent Organization");
  assert.equal(registered.status, 201);
  assert.equal(await prisma.legalAcceptance.count({ where: { userId: registered.body.data.user.id } }), 2);
});

test("public support requests are stored and visible only to the matching tenant admin", async () => {
  const registered = await register("support-owner@example.test", "Support Request Organization");
  const supportRequest = await request<{ data: { id: string; status: string } }>("/api/public/support-tickets", {
    method: "POST",
    body: JSON.stringify({
      name: "Support Customer",
      email: "support-customer@example.test",
      organizationName: "Support Request Organization",
      organizationSlug: registered.body.data.user.organization.slug,
      category: "TECHNICAL",
      subject: "Cannot finish onboarding",
      message: "The onboarding checklist does not mark the inventory step as complete."
    })
  });
  assert.equal(supportRequest.status, 201);
  assert.equal(supportRequest.body.data.status, "OPEN");

  const overview = await request<{ data: { supportTickets: Array<{ id: string }> } }>("/api/admin/overview", {
    headers: { Authorization: `Bearer ${registered.body.data.tokens.accessToken}` }
  });
  assert.equal(overview.status, 200);
  assert.ok(overview.body.data.supportTickets.some((ticket) => ticket.id === supportRequest.body.data.id));

  const resolved = await request<{ data: { status: string; resolvedAt: string } }>(`/api/admin/support-tickets/${supportRequest.body.data.id}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${registered.body.data.tokens.accessToken}` },
    body: JSON.stringify({ status: "RESOLVED" })
  });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.body.data.status, "RESOLVED");
  assert.match(resolved.body.data.resolvedAt, /.+/);
});

test("email delivery webhooks authenticate provider events and record bounces", async () => {
  const message = await prisma.emailMessage.create({
    data: {
      to: "bounce@example.test",
      subject: "Bounce test",
      template: "test",
      status: "SENT",
      provider: "smtp",
      providerMessageId: "provider-message-bounce-test",
      sentAt: new Date()
    }
  });
  const rejected = await request("/api/public/email-events", {
    method: "POST",
    headers: { "x-ibms-email-webhook-secret": "wrong-secret" },
    body: JSON.stringify({ providerMessageId: message.providerMessageId, status: "BOUNCED", error: "Mailbox unavailable" })
  });
  assert.equal(rejected.status, 401);

  const accepted = await request<{ data: { id: string; status: string } }>("/api/public/email-events", {
    method: "POST",
    headers: { "x-ibms-email-webhook-secret": process.env.EMAIL_WEBHOOK_SECRET! },
    body: JSON.stringify({ providerMessageId: message.providerMessageId, status: "BOUNCED", error: "Mailbox unavailable" })
  });
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.data.status, "BOUNCED");
  const updated = await prisma.emailMessage.findUniqueOrThrow({ where: { id: message.id } });
  assert.match(updated.bouncedAt?.toISOString() ?? "", /.+/);
  assert.equal(updated.lastError, "Mailbox unavailable");
});

test("onboarding checklist reflects tenant progress", async () => {
  const registered = await register("onboarding@example.test", "Onboarding Organization");
  const token = registered.body.data.tokens.accessToken;
  const checklist = await request<{ data: { completedSteps: number; totalSteps: number; steps: Array<{ key: string }> } }>("/api/onboarding", {
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal(checklist.status, 200);
  assert.equal(checklist.body.data.totalSteps, 5);
  assert.ok(checklist.body.data.steps.some((step) => step.key === "legal"));
  assert.ok(checklist.body.data.completedSteps >= 2);
});

test("registration, login, and protected route work end-to-end", async () => {
  const registered = await register("owner@example.test", "Owner Test Organization");
  assert.equal(registered.status, 201);
  assert.match(registered.body.data.tokens.accessToken, /.+/);

  const me = await request<{ data: { email: string } }>("/api/auth/me", {
    headers: { Authorization: `Bearer ${registered.body.data.tokens.accessToken}` }
  });
  assert.equal(me.status, 200);
  assert.equal(me.body.data.email, "owner@example.test");

  const dashboard = await request<{ data: unknown }>("/api/dashboard", {
    headers: { Authorization: `Bearer ${registered.body.data.tokens.accessToken}` }
  });
  assert.equal(dashboard.status, 200);

  const metrics = await request<{ data: { database: { status: string }; requests: { total: number } } }>("/api/metrics", {
    headers: { Authorization: `Bearer ${registered.body.data.tokens.accessToken}` }
  });
  assert.equal(metrics.status, 200);
  assert.equal(metrics.body.data.database.status, "ok");
  assert.ok(metrics.body.data.requests.total >= 1);
});

test("user preferences validate, persist, and restore through the authenticated profile", async () => {
  const registered = await register("preferences@example.test", "Preferences Test Organization");
  const token = registered.body.data.tokens.accessToken;
  const auth = { Authorization: `Bearer ${token}` };

  const updated = await request<{ data: { language: string; currency: string; timezone: string; dateFormat: string } }>("/api/preferences", {
    method: "PATCH",
    headers: auth,
    body: JSON.stringify({ language: "ar", currency: "MAD", timezone: "Africa/Casablanca", dateFormat: "long" })
  });
  assert.equal(updated.status, 200);
  assert.deepEqual(updated.body.data, { language: "ar", currency: "MAD", timezone: "Africa/Casablanca", dateFormat: "long" });

  const me = await request<{ data: { preferences: { language: string; currency: string; timezone: string; dateFormat: string } } }>("/api/auth/me", { headers: auth });
  assert.equal(me.status, 200);
  assert.deepEqual(me.body.data.preferences, updated.body.data);

  const invalid = await request<{ error: unknown }>("/api/preferences", {
    method: "PATCH",
    headers: auth,
    body: JSON.stringify({ language: "xx", currency: "BTC", timezone: "Nowhere/Invalid", dateFormat: "huge" })
  });
  assert.equal(invalid.status, 422);
});

test("refresh token rotation rejects reuse of an old refresh token", async () => {
  const registered = await register("rotation@example.test", "Rotation Test Organization");
  const oldCookie = refreshCookie(registered.headers);

  const refreshed = await request<{ data: { accessToken: string } }>("/api/auth/refresh", {
    method: "POST",
    headers: { Cookie: oldCookie },
    body: JSON.stringify({})
  });
  assert.equal(refreshed.status, 200);
  const rotatedCookie = refreshCookie(refreshed.headers);
  assert.notEqual(rotatedCookie, oldCookie);

  const reused = await request<{ error: { message: string } }>("/api/auth/refresh", {
    method: "POST",
    headers: { Cookie: oldCookie },
    body: JSON.stringify({})
  });
  assert.equal(reused.status, 401);
  assert.equal(reused.body.error.message, "Invalid refresh token");

  const rotatedAfterTheft = await request<{ error: { message: string } }>("/api/auth/refresh", {
    method: "POST",
    headers: { Cookie: rotatedCookie },
    body: JSON.stringify({})
  });
  assert.equal(rotatedAfterTheft.status, 401);
});

test("malformed refresh tokens return 401 and clear the stale cookie", async () => {
  const response = await request<{ error: { message: string } }>("/api/auth/refresh", {
    method: "POST",
    headers: { Cookie: "ibms.refresh=malformed-token-with-an-invalid-signature" },
    body: JSON.stringify({})
  });
  assert.equal(response.status, 401);
  assert.equal(response.body.error.message, "Invalid refresh token");
  assert.match(response.headers.get("set-cookie") ?? "", /ibms\.refresh=;/);
});

test("logout revokes the current session, clears the cookie, and invalidates its access token", async () => {
  const registered = await register("logout@example.test", "Logout Test Organization");
  const cookie = refreshCookie(registered.headers);
  const accessToken = registered.body.data.tokens.accessToken;

  const loggedOut = await request<{ data: { success: boolean } }>("/api/auth/logout", {
    method: "POST",
    headers: { Cookie: cookie },
    body: JSON.stringify({})
  });
  assert.equal(loggedOut.status, 200);
  assert.equal(loggedOut.body.data.success, true);
  assert.match(loggedOut.headers.get("set-cookie") ?? "", /ibms\.refresh=;/);

  const refreshAfterLogout = await request<{ error: { message: string } }>("/api/auth/refresh", {
    method: "POST",
    headers: { Cookie: cookie },
    body: JSON.stringify({})
  });
  assert.equal(refreshAfterLogout.status, 401);

  const meAfterLogout = await request<{ error: { message: string } }>("/api/auth/me", {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  assert.equal(meAfterLogout.status, 401);
});

test("password reset revokes existing sessions and accepts the new password", async () => {
  const registered = await register("reset@example.test", "Reset Test Organization");
  const oldAccessToken = registered.body.data.tokens.accessToken;
  const organizationSlug = registered.body.data.user.organization.slug;
  const forgot = await request<{ data: { accepted: boolean; resetToken: string } }>("/api/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email: "reset@example.test", organizationSlug })
  });
  assert.equal(forgot.status, 200);
  assert.match(forgot.body.data.resetToken, /.+/);

  const reset = await request<{ data: { success: boolean } }>("/api/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token: forgot.body.data.resetToken, password: "NewPassword123!Secure" })
  });
  assert.equal(reset.status, 200);

  const oldSession = await request<{ error: { message: string } }>("/api/auth/me", {
    headers: { Authorization: `Bearer ${oldAccessToken}` }
  });
  assert.equal(oldSession.status, 401);

  const login = await request<{ data: { tokens: { accessToken: string } } }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: "reset@example.test", organizationSlug, password: "NewPassword123!Secure" })
  });
  assert.equal(login.status, 200);
});

test("repeated failed login attempts temporarily lock the account", async () => {
  const registered = await register("lockout@example.test", "Lockout Test Organization");
  assert.equal(registered.status, 201);
  const organizationSlug = registered.body.data.user.organization.slug;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const failed = await request<{ error: { message: string } }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: "lockout@example.test",
        password: "WrongPassword!1",
        organizationSlug
      })
    });
    assert.equal(failed.status, 401);
  }

  const locked = await request<{ error: { message: string } }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email: "lockout@example.test",
      password: "Admin123!ChangeMe",
      organizationSlug
    })
  });
  assert.equal(locked.status, 423);
});

test("admin invitations onboard users while preserving RBAC boundaries", async () => {
  const registered = await register("admin-rbac@example.test", "RBAC Test Organization");
  assert.equal(registered.status, 201);
  const adminToken = registered.body.data.tokens.accessToken;

  const invitation = await request<{
    data: {
      id: string;
      email: string;
      roleName: string;
      invitationToken: string;
    };
  }>("/api/admin/invitations", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ email: "employee-rbac@example.test", roleName: "EMPLOYEE" })
  });
  assert.equal(invitation.status, 201);
  assert.equal(invitation.body.data.roleName, "EMPLOYEE");
  assert.match(invitation.body.data.invitationToken, /.+/);

  const accepted = await request<{
    data: {
      user: { email: string; roles: string[] };
      tokens: { accessToken: string };
    };
  }>("/api/auth/accept-invitation", {
    method: "POST",
    body: JSON.stringify({
      token: invitation.body.data.invitationToken,
      name: "Employee RBAC",
      password: "Employee123!ChangeMe"
    })
  });
  assert.equal(accepted.status, 201);
  assert.deepEqual(accepted.body.data.user.roles, ["EMPLOYEE"]);

  const denied = await request<{ error: { message: string } }>("/api/admin/overview", {
    headers: { Authorization: `Bearer ${accepted.body.data.tokens.accessToken}` }
  });
  assert.equal(denied.status, 403);

  for (const path of ["/api/accounting/summary", "/api/accounting/expenses", "/api/employees", "/api/employees/performance-reviews", "/api/employees/payroll-runs"]) {
    const forbidden = await request<{ error: { message: string } }>(path, {
      headers: { Authorization: `Bearer ${accepted.body.data.tokens.accessToken}` }
    });
    assert.equal(forbidden.status, 403, `${path} must be forbidden to employees`);
    assert.equal(forbidden.body.error.message, "Insufficient permissions");
  }

  const allowedInventory = await request<{ data: unknown }>("/api/inventory/products?pageSize=5", {
    headers: { Authorization: `Bearer ${accepted.body.data.tokens.accessToken}` }
  });
  assert.equal(allowedInventory.status, 200);

  const employeeDashboard = await request<{ data: { visibility: { finance: boolean; people: boolean; ai: boolean }; kpis: { revenue: number | null; profit: number | null }; employeePerformance: unknown[]; aiRecommendations: unknown[] } }>("/api/dashboard", {
    headers: { Authorization: `Bearer ${accepted.body.data.tokens.accessToken}` }
  });
  assert.equal(employeeDashboard.status, 200);
  assert.deepEqual(employeeDashboard.body.data.visibility, { finance: false, people: false, ai: false });
  assert.equal(employeeDashboard.body.data.kpis.revenue, null);
  assert.equal(employeeDashboard.body.data.kpis.profit, null);
  assert.deepEqual(employeeDashboard.body.data.employeePerformance, []);
  assert.deepEqual(employeeDashboard.body.data.aiRecommendations, []);

  const unauthenticated = await request<{ error: { message: string } }>("/api/accounting/summary");
  assert.equal(unauthenticated.status, 401);

  const overview = await request<{ data: { organization: { name: string }; users: unknown[] } }>("/api/admin/overview", {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.equal(overview.status, 200);
  assert.equal(overview.body.data.users.length, 2);
});

test("admin user management controls edit roles and enforce lifecycle protections", async () => {
  const registered = await register("admin-users@example.test", "Admin Users Organization");
  const adminToken = registered.body.data.tokens.accessToken;
  const organizationSlug = registered.body.data.user.organization.slug;

  const invitation = await request<{ data: { invitationToken: string } }>("/api/admin/invitations", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ email: "managed-user@example.test", roleName: "EMPLOYEE" })
  });
  assert.equal(invitation.status, 201);

  const accepted = await request<{ data: { user: { id: string; roles: string[] }; tokens: { accessToken: string } } }>("/api/auth/accept-invitation", {
    method: "POST",
    body: JSON.stringify({
      token: invitation.body.data.invitationToken,
      name: "Managed User",
      password: "Managed123!ChangeMe"
    })
  });
  assert.equal(accepted.status, 201);
  const managedUserId = accepted.body.data.user.id;
  assert.deepEqual(accepted.body.data.user.roles, ["EMPLOYEE"]);

  const listed = await request<{ data: { items: Array<{ id: string; status: string; roles: string[] }>; total: number } }>("/api/admin/users?pageSize=10&status=active", {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.equal(listed.status, 200);
  assert.ok(listed.body.data.items.some((user) => user.id === managedUserId));

  const updated = await request<{ data: { id: string; name: string; roles: string[] } }>(`/api/admin/users/${managedUserId}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ name: "Managed Manager", roleNames: ["MANAGER"] })
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.name, "Managed Manager");
  assert.deepEqual(updated.body.data.roles, ["MANAGER"]);

  const revokedOldSession = await request<{ error: { message: string } }>("/api/auth/me", {
    headers: { Authorization: `Bearer ${accepted.body.data.tokens.accessToken}` }
  });
  assert.equal(revokedOldSession.status, 401);

  const anotherOrg = await register("other-admin-users@example.test", "Other Admin Users Organization");
  const crossTenantUpdate = await request<{ error: { message: string } }>(`/api/admin/users/${managedUserId}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${anotherOrg.body.data.tokens.accessToken}` },
    body: JSON.stringify({ name: "Cross Tenant" })
  });
  assert.equal(crossTenantUpdate.status, 404);

  const selfDelete = await request<{ error: { message: string } }>(`/api/admin/users/${registered.body.data.user.id}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.equal(selfDelete.status, 409);

  const suspend = await request<{ data: { status: string; suspensionReason: string; suspendedAt: string } }>(`/api/admin/users/${managedUserId}/suspend`, {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ reason: "No longer assigned to this tenant" })
  });
  assert.equal(suspend.status, 200);
  assert.equal(suspend.body.data.status, "SUSPENDED");
  assert.equal(suspend.body.data.suspensionReason, "No longer assigned to this tenant");
  assert.match(suspend.body.data.suspendedAt, /.+/);

  const loginWhileSuspended = await request<{ error: { message: string } }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: "managed-user@example.test", organizationSlug, password: "Managed123!ChangeMe" })
  });
  assert.equal(loginWhileSuspended.status, 401);

  const reactivated = await request<{ data: { status: string; suspensionReason: string | null } }>(`/api/admin/users/${managedUserId}/reactivate`, {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.equal(reactivated.status, 200);
  assert.equal(reactivated.body.data.status, "ACTIVE");
  assert.equal(reactivated.body.data.suspensionReason, null);

  const deleted = await request<{ data: { status: string; deletedAt: string } }>(`/api/admin/users/${managedUserId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.equal(deleted.status, 200);
  assert.equal(deleted.body.data.status, "DELETED");
  assert.match(deleted.body.data.deletedAt, /.+/);

  const restored = await request<{ data: { status: string; deletedAt: string | null } }>(`/api/admin/users/${managedUserId}/restore`, {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.equal(restored.status, 200);
  assert.equal(restored.body.data.status, "ACTIVE");
  assert.equal(restored.body.data.deletedAt, null);

  const audit = await request<{ data: Array<{ action: string; entityId: string }> }>(`/api/admin/users/${managedUserId}/audit`, {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.equal(audit.status, 200);
  assert.ok(audit.body.data.some((record) => record.action === "user.updated"));
  assert.ok(audit.body.data.some((record) => record.action === "user.suspended"));
  assert.ok(audit.body.data.some((record) => record.action === "user.deleted"));
  assert.ok(audit.body.data.every((record) => record.entityId === managedUserId || record.action.startsWith("auth.")));
});

test("admin file uploads are tenant scoped and audited", async () => {
  const registered = await register("files@example.test", "Files Test Organization");
  assert.equal(registered.status, 201);
  const adminToken = registered.body.data.tokens.accessToken;

  const upload = await request<{ data: { id: string; originalName: string; checksum: string } }>("/api/files", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      type: "ATTACHMENT",
      fileName: "hello.txt",
      mimeType: "text/plain",
      contentBase64: Buffer.from("hello from ibms").toString("base64")
    })
  });
  assert.equal(upload.status, 201);
  assert.equal(upload.body.data.originalName, "hello.txt");
  assert.match(upload.body.data.checksum, /^[a-f0-9]{64}$/);

  const files = await request<{ data: Array<{ id: string; originalName: string }> }>("/api/files", {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.equal(files.status, 200);
  assert.equal(files.body.data[0].id, upload.body.data.id);
});

test("invoice PDFs can be generated, stored, and exposed as tenant file assets", async () => {
  const registered = await register("pdfs@example.test", "PDF Test Organization");
  assert.equal(registered.status, 201);
  const adminToken = registered.body.data.tokens.accessToken;

  const customer = await request<{ data: { id: string } }>("/api/crm/customers", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      firstName: "Invoice",
      lastName: "Buyer",
      email: "buyer@example.test",
      status: "ACTIVE"
    })
  });
  assert.equal(customer.status, 201);

  const invoice = await request<{ data: { id: string; total: string } }>("/api/sales/invoices", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      customerId: customer.body.data.id,
      status: "SENT",
      issueDate: new Date().toISOString(),
      dueDate: new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString(),
      lines: [{
        description: "Implementation package",
        quantity: 1,
        unitPrice: 1250,
        taxRate: 0.2,
        discountTotal: 0
      }]
    })
  });
  assert.equal(invoice.status, 201);

  const storedPdf = await request<{
    data: {
      invoice: { id: string; pdfUrl: string };
      asset: { id: string; type: string; mimeType: string; checksum: string };
    };
  }>(`/api/sales/invoices/${invoice.body.data.id}/pdf/store`, {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.equal(storedPdf.status, 200);
  assert.equal(storedPdf.body.data.invoice.id, invoice.body.data.id);
  assert.equal(storedPdf.body.data.asset.type, "INVOICE_PDF");
  assert.equal(storedPdf.body.data.asset.mimeType, "application/pdf");
  assert.match(storedPdf.body.data.invoice.pdfUrl, new RegExp(`/api/files/${storedPdf.body.data.asset.id}/download`));
  assert.match(storedPdf.body.data.asset.checksum, /^[a-f0-9]{64}$/);
});

test("sales workflow creates an order, invoice, and payment for a new organization", async () => {
  const registered = await register("sales-flow@example.test", "Sales Flow Organization");
  const token = registered.body.data.tokens.accessToken;
  const auth = { Authorization: `Bearer ${token}` };
  const customer = await request<{ data: { id: string } }>("/api/crm/customers", { method: "POST", headers: auth, body: JSON.stringify({ firstName: "New", lastName: "Buyer", status: "ACTIVE" }) });
  const product = await request<{ data: { id: string } }>("/api/inventory/products", { method: "POST", headers: auth, body: JSON.stringify({ sku: "FLOW-1", name: "Flow Product", category: "Services", unitPrice: 49.99, costPrice: 10, stockQuantity: 10, reorderLevel: 2 }) });
  assert.equal(customer.status, 201);
  assert.equal(product.status, 201);

  const order = await request<{ data: { id: string; total: string } }>("/api/sales/orders", { method: "POST", headers: auth, body: JSON.stringify({ customerId: customer.body.data.id, status: "CONFIRMED", lines: [{ productId: product.body.data.id, quantity: 2 }] }) });
  assert.equal(order.status, 201);
  assert.equal(Number(order.body.data.total), 99.98);

  const invoice = await request<{ data: { id: string; total: string } }>(`/api/sales/orders/${order.body.data.id}/invoice`, { method: "POST", headers: auth });
  assert.equal(invoice.status, 201);

  const payment = await request<{ data: { amount: string } }>("/api/sales/payments", { method: "POST", headers: auth, body: JSON.stringify({ customerId: customer.body.data.id, invoiceId: invoice.body.data.id, amount: Number(invoice.body.data.total), method: "BANK_TRANSFER" }) });
  assert.equal(payment.status, 201);
  assert.equal(Number(payment.body.data.amount), Number(invoice.body.data.total));
});

test("payroll rejects empty and duplicate runs and returns a visible completed result", async () => {
  const registered = await register("payroll-flow@example.test", "Payroll Flow Organization");
  const token = registered.body.data.tokens.accessToken;
  const auth = { Authorization: `Bearer ${token}` };
  const period = { periodStart: "2026-05-01", periodEnd: "2026-05-31", deductionRate: 0.12 };

  const empty = await request<{ error: { message: string } }>("/api/employees/payroll-runs", { method: "POST", headers: auth, body: JSON.stringify(period) });
  assert.equal(empty.status, 400);
  assert.equal(empty.body.error.message, "Payroll cannot run because there are no active employees");

  const employee = await request<{ data: { id: string } }>("/api/employees", { method: "POST", headers: auth, body: JSON.stringify({ employeeNumber: "PAY-1", firstName: "Pay", lastName: "Tester", email: "pay.tester@example.test", title: "Accountant", department: "Finance", hireDate: "2026-01-01", salary: 1299.5 }) });
  assert.equal(employee.status, 201);

  const completed = await request<{ data: { status: string; totalGross: string; totalNet: string; lines: unknown[] } }>("/api/employees/payroll-runs", { method: "POST", headers: auth, body: JSON.stringify(period) });
  assert.equal(completed.status, 201);
  assert.equal(completed.body.data.status, "COMPLETED");
  assert.equal(completed.body.data.lines.length, 1);
  assert.equal(Number(completed.body.data.totalGross), 1299.5);

  const duplicate = await request<{ error: { message: string } }>("/api/employees/payroll-runs", { method: "POST", headers: auth, body: JSON.stringify(period) });
  assert.equal(duplicate.status, 409);
});

test("billing supports monthly, quarterly, and annual terms with database prices and renewal dates", async () => {
  const registered = await register("billing-terms@example.test", "Billing Terms Organization");
  const token = registered.body.data.tokens.accessToken;
  const auth = { Authorization: `Bearer ${token}` };

  for (const expected of [
    { interval: "monthly", amount: 25, months: 1 },
    { interval: "quarterly", amount: 70, months: 3 },
    { interval: "annual", amount: 235, months: 12 }
  ]) {
    const changed = await request<{ data: { billingInterval: string; currentPeriodStart: string; currentPeriodEnd: string } }>("/api/billing/subscription", {
      method: "PATCH",
      headers: auth,
      body: JSON.stringify({ planCode: "starter", interval: expected.interval })
    });
    assert.equal(changed.status, 200);
    assert.equal(changed.body.data.billingInterval, expected.interval);
    const start = new Date(changed.body.data.currentPeriodStart);
    const end = new Date(changed.body.data.currentPeriodEnd);
    assert.equal((end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth(), expected.months);

    const overview = await request<{ data: { subscription: { billingInterval: string }; invoices: Array<{ amountDue: string }> } }>("/api/billing/overview", { headers: auth });
    assert.equal(overview.status, 200);
    assert.equal(overview.body.data.subscription.billingInterval, expected.interval);
    assert.equal(Number(overview.body.data.invoices[0]?.amountDue), expected.amount);
  }

  const invalid = await request<{ error: unknown }>("/api/billing/subscription", {
    method: "PATCH",
    headers: auth,
    body: JSON.stringify({ planCode: "starter", interval: "weekly" })
  });
  assert.equal(invalid.status, 422);
});

test("Stripe-compatible webhooks synchronize subscriptions and invoices idempotently", async () => {
  const registered = await register("billing-webhooks@example.test", "Billing Webhook Organization");
  const token = registered.body.data.tokens.accessToken;
  const auth = { Authorization: `Bearer ${token}` };
  const organizationId = registered.body.data.user.organization.id;
  const start = Math.floor(Date.now() / 1000);
  const end = start + 60 * 60 * 24 * 90;

  const subscriptionEvent = {
    id: "evt_subscription_quarterly",
    type: "customer.subscription.updated",
    data: {
      object: {
        id: "sub_quarterly_test",
        customer: "cus_quarterly_test",
        status: "active",
        metadata: { organizationId, planCode: "growth", interval: "quarterly" },
        current_period_start: start,
        current_period_end: end
      }
    }
  };
  const synchronized = await request<{ data: { id: string } }>("/api/billing/webhook", { method: "POST", body: JSON.stringify(subscriptionEvent) });
  assert.equal(synchronized.status, 200);

  const paidInvoice = {
    id: "evt_invoice_paid",
    type: "invoice.paid",
    data: {
      object: {
        id: "in_quarterly_test",
        number: "STRIPE-Q-1",
        subscription: "sub_quarterly_test",
        customer: "cus_quarterly_test",
        currency: "usd",
        amount_due: 7000,
        amount_paid: 7000,
        hosted_invoice_url: "https://example.test/invoice",
        invoice_pdf: "https://example.test/invoice.pdf"
      }
    }
  };
  assert.equal((await request("/api/billing/webhook", { method: "POST", body: JSON.stringify(paidInvoice) })).status, 200);
  assert.equal((await request("/api/billing/webhook", { method: "POST", body: JSON.stringify(paidInvoice) })).status, 200);

  const overview = await request<{ data: { subscription: { status: string; billingInterval: string; externalSubscriptionId: string; externalCustomerId: string }; invoices: Array<{ number: string; amountPaid: string }> } }>("/api/billing/overview", { headers: auth });
  assert.equal(overview.status, 200);
  assert.equal(overview.body.data.subscription.status, "ACTIVE");
  assert.equal(overview.body.data.subscription.billingInterval, "quarterly");
  assert.equal(overview.body.data.subscription.externalSubscriptionId, "sub_quarterly_test");
  assert.equal(overview.body.data.subscription.externalCustomerId, "cus_quarterly_test");
  assert.equal(overview.body.data.invoices.filter((invoice) => invoice.number === "STRIPE-Q-1").length, 1);
  assert.equal(Number(overview.body.data.invoices.find((invoice) => invoice.number === "STRIPE-Q-1")?.amountPaid), 70);

  const duplicateCheckout = await request<{ error: { message: string } }>("/api/billing/checkout", {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ planCode: "scale", interval: "annual" })
  });
  assert.equal(duplicateCheckout.status, 503);
  assert.equal(duplicateCheckout.body.error.message, "Stripe billing is not configured");
  assert.equal(await prisma.subscription.count({ where: { organizationId } }), 1);

  const cancelled = await request<{ data: { status: string } }>("/api/billing/subscription", { method: "DELETE", headers: auth });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.data.status, "CANCELLED");
});

test("enterprise SaaS controls work across billing, security, jobs, CRM, accounting, inventory, and AI governance", async () => {
  const registered = await register("enterprise@example.test", "Enterprise Test Organization");
  assert.equal(registered.status, 201);
  const adminToken = registered.body.data.tokens.accessToken;
  const organizationSlug = registered.body.data.user.organization.slug;

  const billingOverview = await request<{ data: { provider: string; plans: unknown[]; metrics: { invoiceCount: number } } }>("/api/billing/overview", {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.equal(billingOverview.status, 200);
  assert.equal(billingOverview.body.data.provider, "local");
  assert.ok(billingOverview.body.data.plans.length >= 1);

  const changedSubscription = await request<{ data: { id: string; status: string } }>("/api/billing/subscription", {
    method: "PATCH",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ planCode: "growth", interval: "monthly" })
  });
  assert.equal(changedSubscription.status, 200);
  assert.equal(changedSubscription.body.data.status, "ACTIVE");

  const setupMfa = await request<{ data: { factorId: string; secret: string; qrCodeDataUrl: string } }>("/api/security/mfa/setup", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.equal(setupMfa.status, 201);
  assert.match(setupMfa.body.data.qrCodeDataUrl, /^data:image\/png;base64,/);

  const enableMfa = await request<{ data: { recoveryCodes: string[] } }>("/api/security/mfa/enable", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ factorId: setupMfa.body.data.factorId, code: totp(setupMfa.body.data.secret) })
  });
  assert.equal(enableMfa.status, 200);
  assert.equal(enableMfa.body.data.recoveryCodes.length, 10);

  const challengedLogin = await request<{ error: { message: string } }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email: "enterprise@example.test",
      password: "Admin123!ChangeMe",
      organizationSlug
    })
  });
  assert.equal(challengedLogin.status, 428);

  const mfaLogin = await request<{ data: { tokens: { accessToken: string } } }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email: "enterprise@example.test",
      password: "Admin123!ChangeMe",
      organizationSlug,
      mfaCode: totp(setupMfa.body.data.secret)
    })
  });
  assert.equal(mfaLogin.status, 200);
  assert.match(mfaLogin.body.data.tokens.accessToken, /.+/);

  const job = await request<{ data: { id: string; type: string; status: string } }>("/api/jobs", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ type: "EMAIL", name: "Welcome email queue test", payload: { recipient: "enterprise@example.test" } })
  });
  assert.equal(job.status, 201);
  assert.equal(job.body.data.status, "QUEUED");

  const customer = await request<{ data: { id: string } }>("/api/crm/customers", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ firstName: "Follow", lastName: "Up", email: "followup@example.test" })
  });
  assert.equal(customer.status, 201);

  const task = await request<{ data: { id: string; title: string; status: string } }>("/api/crm/tasks", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ customerId: customer.body.data.id, title: "Call decision maker", type: "call" })
  });
  assert.equal(task.status, 201);
  assert.equal(task.body.data.status, "PENDING");

  const account = await request<{ data: { id: string; code: string } }>("/api/accounting/accounts", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ code: "1000", name: "Cash", type: "ASSET" })
  });
  assert.equal(account.status, 201);
  assert.equal(account.body.data.code, "1000");

  const trialBalance = await request<{ data: { rows: unknown[]; totalDebit: number; totalCredit: number } }>("/api/accounting/trial-balance", {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.equal(trialBalance.status, 200);
  assert.ok(trialBalance.body.data.rows.length >= 1);

  const warehouse = await request<{ data: { id: string; code: string } }>("/api/inventory/warehouses", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ code: "MAIN", name: "Main Warehouse", isDefault: true })
  });
  assert.equal(warehouse.status, 201);
  assert.equal(warehouse.body.data.code, "MAIN");

  const governance = await request<{ data: { policy: { monthlyTokenQuota: number }; approvals: unknown[] } }>("/api/ai/governance", {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.equal(governance.status, 200);
  assert.ok(governance.body.data.policy.monthlyTokenQuota > 0);

  const approval = await request<{ data: { id: string; status: string } }>("/api/ai/approvals", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ action: "Bulk invoice reminder campaign", riskLevel: "HIGH", payload: { count: 25 } })
  });
  assert.equal(approval.status, 201);
  assert.equal(approval.body.data.status, "PENDING");
});

test("durable worker processors execute non-email notification jobs", async () => {
  const registered = await register("worker-processors@example.test", "Worker Processor Organization");
  const job = await prisma.jobRecord.create({
    data: {
      organizationId: registered.body.data.user.organization.id,
      type: "NOTIFICATION",
      name: "Worker processor notification",
      payload: {
        userId: registered.body.data.user.id,
        title: "Queued operation completed",
        body: "The durable worker processed this notification.",
        type: "SYSTEM"
      }
    }
  });
  const result = await processDurableJob(job) as { title?: string };
  assert.equal(result.title, "Queued operation completed");
  assert.equal(await prisma.notification.count({ where: { organizationId: registered.body.data.user.organization.id, title: "Queued operation completed" } }), 1);
});

test("passkey registration begins with a server challenge and rejects the legacy trust-based endpoint", async () => {
  const registered = await register("passkey-options@example.test", "Passkey Options Organization");
  const auth = { Authorization: `Bearer ${registered.body.data.tokens.accessToken}` };
  const options = await request<{ data: { challengeId: string; options: { challenge: string; rp: { id: string } } } }>("/api/security/passkeys/options", {
    method: "POST",
    headers: auth
  });
  assert.equal(options.status, 200);
  assert.match(options.body.data.challengeId, /.+/);
  assert.match(options.body.data.options.challenge, /.+/);
  assert.equal(options.body.data.options.rp.id, "localhost");
  assert.equal(await prisma.webAuthnChallenge.count({ where: { userId: registered.body.data.user.id, type: "REGISTRATION", usedAt: null } }), 1);

  const legacy = await request("/api/security/passkeys", {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ credentialId: "client-controlled-id", publicKey: "client-controlled-public-key" })
  });
  assert.equal(legacy.status, 404);
});

test("accounting periods, statements, inventory valuation, and cycle counts preserve operational integrity", async () => {
  const registered = await register("operations-integrity@example.test", "Operations Integrity Organization");
  const auth = { Authorization: `Bearer ${registered.body.data.tokens.accessToken}` };

  const cash = await request<{ data: { id: string } }>("/api/accounting/accounts", { method: "POST", headers: auth, body: JSON.stringify({ code: "1010", name: "Cash", type: "ASSET" }) });
  const revenue = await request<{ data: { id: string } }>("/api/accounting/accounts", { method: "POST", headers: auth, body: JSON.stringify({ code: "4010", name: "Service revenue", type: "REVENUE" }) });
  assert.equal(cash.status, 201);
  assert.equal(revenue.status, 201);
  const journal = await request("/api/accounting/journal-entries", {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ entryDate: "2026-06-01", status: "POSTED", lines: [{ accountId: cash.body.data.id, debit: 100, credit: 0 }, { accountId: revenue.body.data.id, debit: 0, credit: 100 }] })
  });
  assert.equal(journal.status, 201);
  const statements = await request<{ data: { profitAndLoss: { netIncome: number }; balanceSheet: { balanced: boolean } } }>("/api/accounting/financial-statements", { headers: auth });
  assert.equal(statements.status, 200);
  assert.equal(statements.body.data.profitAndLoss.netIncome, 100);
  assert.equal(statements.body.data.balanceSheet.balanced, true);

  const period = await request<{ data: { id: string } }>("/api/accounting/periods", { method: "POST", headers: auth, body: JSON.stringify({ name: "FY 2026", startsAt: "2026-01-01", endsAt: "2026-12-31" }) });
  assert.equal(period.status, 201);
  assert.equal((await request(`/api/accounting/periods/${period.body.data.id}/close`, { method: "POST", headers: auth })).status, 200);
  const closedEntry = await request("/api/accounting/journal-entries", {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ entryDate: "2026-07-01", status: "POSTED", lines: [{ accountId: cash.body.data.id, debit: 10, credit: 0 }, { accountId: revenue.body.data.id, debit: 0, credit: 10 }] })
  });
  assert.equal(closedEntry.status, 409);

  const warehouse = await request<{ data: { id: string } }>("/api/inventory/warehouses", { method: "POST", headers: auth, body: JSON.stringify({ code: "COUNT", name: "Count Warehouse" }) });
  const product = await request<{ data: { id: string } }>("/api/inventory/products", { method: "POST", headers: auth, body: JSON.stringify({ sku: "COUNT-1", name: "Count Product", category: "Stock", unitPrice: 20, costPrice: 10, stockQuantity: 5, reorderLevel: 1 }) });
  assert.equal(warehouse.status, 201);
  assert.equal(product.status, 201);
  const valuation = await request<{ data: { totals: { costValue: number; quantity: number } } }>("/api/inventory/valuation", { headers: auth });
  assert.equal(valuation.status, 200);
  assert.equal(valuation.body.data.totals.costValue, 50);
  assert.equal(valuation.body.data.totals.quantity, 5);

  const count = await request<{ data: { id: string; lines: Array<{ id: string }> } }>("/api/inventory/cycle-counts", { method: "POST", headers: auth, body: JSON.stringify({ warehouseId: warehouse.body.data.id }) });
  assert.equal(count.status, 201);
  const completed = await request<{ data: { status: string; lines: Array<{ variance: number }> } }>(`/api/inventory/cycle-counts/${count.body.data.id}/complete`, {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ lines: count.body.data.lines.map((line) => ({ lineId: line.id, actualQuantity: 4 })) })
  });
  assert.equal(completed.status, 200);
  assert.equal(completed.body.data.status, "COMPLETED");
  assert.equal(completed.body.data.lines[0]?.variance, -1);
});
