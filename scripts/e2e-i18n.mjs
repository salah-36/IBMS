import { existsSync } from "node:fs";
import { chromium } from "playwright-core";

const executablePath = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"
].find((candidate) => existsSync(candidate));
if (!executablePath) throw new Error("Chrome or Edge was not found.");

const baseUrl = process.env.E2E_BASE_URL ?? "http://localhost:5173";
const apiBaseUrl = process.env.E2E_API_URL ?? "http://localhost:4000/api";
const browser = await chromium.launch({ executablePath, headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

try {
  const password = "E2ePassword123!Secure";
  const email = `e2e-i18n-${Date.now()}@example.test`;
  const registration = await fetch(`${apiBaseUrl}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: baseUrl },
    body: JSON.stringify({
      organizationName: `E2E I18N ${Date.now()}`,
      name: "E2E I18N Owner",
      email,
      password,
      acceptTerms: true,
      acceptPrivacy: true
    })
  });
  const payload = await registration.json();
  if (!registration.ok) throw new Error(`E2E registration failed: ${JSON.stringify(payload)}`);

  await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded" });
  await page.getByLabel("Organization slug").fill(payload.data.user.organization.slug);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/dashboard", { timeout: 20_000 });

  await page.getByTestId("language-switcher").selectOption("fr");
  await page.getByRole("heading", { name: "Tableau de bord" }).waitFor();

  await page.getByTestId("currency-switcher").selectOption("MAD");
  await page.getByText(/DH$/).first().waitFor();

  await page.getByTestId("language-switcher").selectOption("ar");
  await page.getByRole("heading", { name: "لوحة التحكم" }).waitFor();
  if (await page.locator("html").getAttribute("dir") !== "rtl") throw new Error("Arabic did not activate RTL.");

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "لوحة التحكم" }).waitFor();
  if (await page.getByTestId("currency-switcher").inputValue() !== "MAD") throw new Error("Currency preference was not restored.");

  await page.getByTestId("language-switcher").selectOption("en");
  await page.getByTestId("currency-switcher").selectOption("USD");
  await page.getByRole("heading", { name: "Dashboard" }).waitFor();
  console.log("I18N E2E passed: French, Arabic RTL, multi-currency, and persistence.");
} finally {
  await context.close();
  await browser.close();
}
