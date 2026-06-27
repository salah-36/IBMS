import { readFile } from "node:fs/promises";
import dotenv from "dotenv";

const file = process.env.ENV_FILE ?? ".env.production";
let source;
try {
  source = await readFile(file, "utf8");
} catch {
  console.error(`Production environment validation failed: ${file} does not exist.`);
  process.exit(1);
}
const values = dotenv.parse(source);
const required = [
  "FRONTEND_DOMAIN", "API_DOMAIN", "ACME_EMAIL", "DATABASE_URL", "JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET",
  "APP_ORIGIN", "VITE_API_URL", "SMTP_HOST", "SMTP_USER", "SMTP_PASS", "SMTP_FROM", "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET", "STRIPE_BILLING_PORTAL_CONFIGURATION_ID", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "MALWARE_SCAN_URL", "MALWARE_SCAN_TOKEN", "SENTRY_DSN",
  "COOKIE_DOMAIN", "WEBAUTHN_RP_ID", "WEBAUTHN_ORIGIN", "DEPLOY_VERIFY_EMAIL", "DEPLOY_VERIFY_PASSWORD",
  "DEPLOY_VERIFY_ORG_SLUG", "OPENAI_API_KEY", "VITE_SUPPORT_EMAIL", "SUPPORT_EMAIL", "EMAIL_WEBHOOK_SECRET"
  ,"REDIS_URL"
];
const placeholderFragments = ["replace", "yourdomain", "your-domain", "your-provider", "example.com", "<", ">"];
const unsafeFragments = ["sk_test_", "pk_test_", "demo", "admin123!changeme", "test-secret", "local-dev"];
const errors = [];

for (const name of required) {
  const value = values[name]?.trim();
  if (!value) {
    errors.push(`${name} is missing`);
    continue;
  }
  if (placeholderFragments.some((fragment) => value.toLowerCase().includes(fragment))) {
    errors.push(`${name} contains a placeholder`);
  }
  if (unsafeFragments.some((fragment) => value.toLowerCase().includes(fragment))) {
    errors.push(`${name} contains a test or demo value`);
  }
}

for (const name of ["APP_ORIGIN", "VITE_API_URL", "BILLING_SUCCESS_URL", "BILLING_CANCEL_URL", "WEBAUTHN_ORIGIN", "MALWARE_SCAN_URL"]) {
  const value = values[name];
  if (!value) continue;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") errors.push(`${name} must use HTTPS`);
    if (["localhost", "127.0.0.1", "0.0.0.0"].includes(url.hostname)) errors.push(`${name} cannot use localhost`);
  } catch {
    errors.push(`${name} is not a valid URL`);
  }
}

for (const name of ["JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET"]) {
  if ((values[name] ?? "").length < 48) errors.push(`${name} must be at least 48 characters`);
}

for (const [name, expected] of [
  ["NODE_ENV", "production"],
  ["DATABASE_MODE", "postgres"],
  ["SECURE_COOKIES", "true"],
  ["REQUIRE_EMAIL_VERIFICATION", "true"],
  ["ENABLE_DEMO_DATA", "false"],
  ["ALLOW_LOCAL_BILLING", "false"]
  ,["REQUIRE_DURABLE_WORKERS", "true"]
]) {
  if (values[name] !== expected) errors.push(`${name} must be ${expected}`);
}

if (values.APP_ORIGIN !== `https://${values.FRONTEND_DOMAIN}`) errors.push("APP_ORIGIN must match FRONTEND_DOMAIN");
if (values.VITE_API_URL !== `https://${values.API_DOMAIN}/api`) errors.push("VITE_API_URL must match API_DOMAIN and end with /api");
if (values.STRIPE_SECRET_KEY && !values.STRIPE_SECRET_KEY.startsWith("sk_live_")) errors.push("STRIPE_SECRET_KEY must be a Stripe live key");
if (values.STRIPE_WEBHOOK_SECRET && !values.STRIPE_WEBHOOK_SECRET.startsWith("whsec_")) errors.push("STRIPE_WEBHOOK_SECRET must be a Stripe webhook signing secret");
if (values.STRIPE_BILLING_PORTAL_CONFIGURATION_ID && !values.STRIPE_BILLING_PORTAL_CONFIGURATION_ID.startsWith("bpc_")) errors.push("STRIPE_BILLING_PORTAL_CONFIGURATION_ID must be a Stripe billing portal configuration id");
if (values.REDIS_URL) {
  try {
    const redis = new URL(values.REDIS_URL);
    if (!["redis:", "rediss:"].includes(redis.protocol)) errors.push("REDIS_URL must use redis:// or rediss://");
    if (["localhost", "127.0.0.1", "0.0.0.0"].includes(redis.hostname)) errors.push("REDIS_URL cannot use localhost");
  } catch {
    errors.push("REDIS_URL is not a valid URL");
  }
}
if (values.DATABASE_URL && (!values.DATABASE_URL.includes("connection_limit=") || !values.DATABASE_URL.includes("pool_timeout="))) errors.push("DATABASE_URL must configure connection_limit and pool_timeout");
if (values.DATABASE_URL && !values.DATABASE_URL.startsWith("postgresql://") && !values.DATABASE_URL.startsWith("postgres://")) errors.push("DATABASE_URL must use managed PostgreSQL");
if (values.FRONTEND_DOMAIN === values.API_DOMAIN) errors.push("FRONTEND_DOMAIN and API_DOMAIN must be separate hostnames");

if (errors.length) {
  console.error(`Production environment validation failed for ${file}:`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`Production environment validation passed for ${file}.`);
