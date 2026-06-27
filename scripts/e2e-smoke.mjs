import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const chromeCandidates = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"
];

const executablePath = chromeCandidates.find((candidate) => existsSync(candidate));
if (!executablePath) {
  throw new Error("Chrome or Edge was not found for the E2E smoke test.");
}

const baseUrl = process.env.E2E_BASE_URL ?? "http://localhost:5173";
const apiBaseUrl = process.env.E2E_API_URL ?? "http://localhost:4000/api";
const routes = ["/dashboard", "/crm", "/inventory", "/sales", "/accounting", "/employees", "/ai", "/reports", "/workflows", "/admin"];
const viewports = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "tablet", width: 768, height: 1024 },
  { name: "mobile", width: 390, height: 844 }
];

const browser = await chromium.launch({ executablePath, headless: true });
const failures = [];

async function createTestOrganization(label) {
  const password = "E2ePassword123!Secure";
  const response = await fetch(`${apiBaseUrl}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseUrl },
    body: JSON.stringify({
      organizationName: `E2E ${label} ${Date.now()}`,
      name: "E2E Owner",
      email: `e2e-${label}-${Date.now()}@example.test`,
      password,
      acceptTerms: true,
      acceptPrivacy: true
    })
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(`E2E registration failed: ${JSON.stringify(payload)}`);
  return { email: payload.data.user.email, organizationSlug: payload.data.user.organization.slug, password };
}

for (const viewport of viewports) {
  const account = await createTestOrganization(viewport.name);
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const consoleIssues = [];
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type())) {
      consoleIssues.push(`${message.type()}: ${message.text()}`);
    }
  });
  page.on("pageerror", (error) => consoleIssues.push(`pageerror: ${error.message}`));

  for (const publicRoute of ["/", "/features", "/pricing", "/help", "/contact", "/legal/terms"]) {
    await page.goto(`${baseUrl}${publicRoute}`, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 12_000 }).catch(() => {});
    const publicResult = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      hasError: /Backend server unavailable|Request failed|Pricing is temporarily unavailable/i.test(document.body.innerText)
    }));
    if (publicResult.scrollWidth > publicResult.clientWidth + 1) failures.push(`${viewport.name} ${publicRoute}: public page horizontal overflow`);
    if (publicResult.hasError) failures.push(`${viewport.name} ${publicRoute}: public page load error`);
  }

  await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded" });
  const loginDefaults = await page.evaluate(() => ({
    organizationSlug: document.querySelector('input[name="organizationSlug"]')?.value ?? "",
    email: document.querySelector('input[name="email"]')?.value ?? "",
    password: document.querySelector('input[name="password"]')?.value ?? ""
  }));
  if (Object.values(loginDefaults).some(Boolean)) failures.push(`${viewport.name}: login form contains prefilled credentials`);
  await page.getByLabel("Organization slug").fill(account.organizationSlug);
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password").fill(account.password);
  await page.getByRole("button", { name: /^Sign in$/ }).click();
  await page.waitForURL("**/dashboard", { timeout: 20_000 });
  await page.waitForLoadState("networkidle", { timeout: 12_000 }).catch(() => {});
  // Anonymous session discovery intentionally receives 401 before login.
  consoleIssues.length = 0;

  if (viewport.name !== "desktop") {
    await page.getByRole("button", { name: /open navigation/i }).click();
    const navVisible = await page.getByRole("link", { name: /CRM/i }).isVisible().catch(() => false);
    if (!navVisible) failures.push(`${viewport.name}: mobile navigation did not open`);
    await page.getByRole("button", { name: /close navigation/i }).click().catch(() => {});
  }

  for (const route of routes) {
    await page.goto(`${baseUrl}${route}`, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 12_000 }).catch(() => {});
    const result = await page.evaluate(() => {
      const text = document.body.innerText;
      return {
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        hasLoadError: /Backend server unavailable|Authentication failed|Could not load|Request failed|Network error/i.test(text)
      };
    });
    if (result.scrollWidth > result.clientWidth + 1) {
      failures.push(`${viewport.name} ${route}: horizontal overflow ${result.scrollWidth}/${result.clientWidth}`);
    }
    if (result.hasLoadError) {
      failures.push(`${viewport.name} ${route}: visible load/auth error`);
    }
  }

  if (consoleIssues.length) {
    failures.push(`${viewport.name}: console issues\n${consoleIssues.join("\n")}`);
  }
  await context.close();
}

await browser.close();

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}

console.log("E2E smoke passed for desktop, tablet, and mobile.");
