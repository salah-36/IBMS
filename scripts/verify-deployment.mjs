const frontendUrl = process.env.FRONTEND_URL ?? process.env.APP_ORIGIN ?? "https://ibms.yourdomain.com";
const apiBaseUrl = process.env.API_BASE_URL ?? process.env.VITE_API_URL ?? "https://api.yourdomain.com/api";
const email = process.env.DEPLOY_VERIFY_EMAIL;
const password = process.env.DEPLOY_VERIFY_PASSWORD;
const organizationSlug = process.env.DEPLOY_VERIFY_ORG_SLUG;
const requireAuth = (process.env.DEPLOY_VERIFY_REQUIRE_AUTH ?? "true").toLowerCase() === "true";

async function readJson(url, init) {
  const response = await fetch(url, init);
  const text = await response.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  if (!response.ok) {
    throw new Error(`${url} failed with ${response.status}: ${typeof body === "string" ? body.slice(0, 300) : JSON.stringify(body).slice(0, 300)}`);
  }
  return body;
}

async function checkFrontend() {
  const response = await fetch(frontendUrl, { redirect: "follow" });
  const html = await response.text();
  if (!response.ok) throw new Error(`Frontend failed with ${response.status}`);
  if (!html.includes("<div id=\"root\"></div>")) throw new Error("Frontend HTML does not look like the IBMS app shell");
  return { status: response.status, url: response.url };
}

async function checkApiHealth() {
  const health = await readJson(`${apiBaseUrl}/health`);
  if (health.status !== "ok") throw new Error(`API health returned ${JSON.stringify(health)}`);
  return health;
}

async function checkAuthenticatedFlow() {
  if (!email || !password || !organizationSlug) {
    if (requireAuth) {
      throw new Error("Authenticated deployment verification requires DEPLOY_VERIFY_EMAIL, DEPLOY_VERIFY_PASSWORD, and DEPLOY_VERIFY_ORG_SLUG");
    }
    return { skipped: true, reason: "DEPLOY_VERIFY_EMAIL, DEPLOY_VERIFY_PASSWORD, and DEPLOY_VERIFY_ORG_SLUG were not provided" };
  }

  const login = await readJson(`${apiBaseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: frontendUrl },
    body: JSON.stringify({ email, password, organizationSlug })
  });
  const token = login.data?.tokens?.accessToken;
  if (!token) throw new Error("Login succeeded but did not return an access token");

  const routes = ["/dashboard", "/admin/overview", "/crm/customers?pageSize=1", "/inventory/products?pageSize=1", "/accounting/summary", "/ai/insights"];
  const results = [];
  for (const route of routes) {
    const data = await readJson(`${apiBaseUrl}${route}`, {
      headers: { Authorization: `Bearer ${token}`, Origin: frontendUrl }
    });
    results.push({ route, ok: Boolean(data) });
  }
  return { skipped: false, routes: results };
}

const checks = {
  frontend: await checkFrontend(),
  apiHealth: await checkApiHealth(),
  authenticatedFlow: await checkAuthenticatedFlow()
};

console.log(JSON.stringify({ ok: true, checkedAt: new Date().toISOString(), frontendUrl, apiBaseUrl, checks }, null, 2));
