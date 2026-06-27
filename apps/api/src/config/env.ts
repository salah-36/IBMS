import "dotenv/config";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const booleanFromEnv = z.preprocess((value) => {
  if (typeof value === "boolean") return value;
  if (typeof value !== "string") return value;
  const normalized = value.trim().toLowerCase();
  if (["true", "1", "yes", "on"].includes(normalized)) return true;
  if (["false", "0", "no", "off", ""].includes(normalized)) return false;
  return value;
}, z.boolean());

const envCandidates = [
  resolve(process.cwd(), ".env"),
  resolve(process.cwd(), "..", ".env"),
  resolve(process.cwd(), "..", "..", ".env"),
  fileURLToPath(new URL("../../.env", import.meta.url)),
  fileURLToPath(new URL("../../../.env", import.meta.url)),
  fileURLToPath(new URL("../../../../.env", import.meta.url))
];

for (const envPath of [...new Set(envCandidates)]) {
  if (existsSync(envPath)) {
    dotenv.config({ path: envPath, override: false });
  }
}

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(4000),
  DATABASE_MODE: z.enum(["postgres", "pglite"]).default("pglite"),
  DATABASE_URL: z.string().url(),
  PGLITE_DATA_DIR: z.string().optional(),
  JWT_ACCESS_SECRET: z.string().min(24),
  JWT_REFRESH_SECRET: z.string().min(24),
  JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_EXPIRES_IN: z.string().default("7d"),
  SESSION_MAX_AGE_DAYS: z.coerce.number().int().positive().default(7),
  AUTH_LOCKOUT_THRESHOLD: z.coerce.number().int().positive().default(5),
  AUTH_LOCKOUT_MINUTES: z.coerce.number().int().positive().default(15),
  REQUIRE_EMAIL_VERIFICATION: booleanFromEnv.default(false),
  REQUIRE_ADMIN_MFA: booleanFromEnv.default(false),
  ENABLE_DEMO_DATA: booleanFromEnv.default(false),
  ALLOW_LOCAL_BILLING: booleanFromEnv.default(false),
  APP_ORIGIN: z.string().default("http://localhost:5173"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  REDIS_URL: z.string().optional(),
  REQUIRE_DURABLE_WORKERS: booleanFromEnv.default(false),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(5),
  READINESS_MAX_DB_LATENCY_MS: z.coerce.number().int().positive().default(1500),
  FILE_STORAGE_DIR: z.string().default("storage"),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().default("IBMS <no-reply@example.com>"),
  SUPPORT_EMAIL: z.string().email().optional(),
  EMAIL_WEBHOOK_SECRET: z.string().min(24).optional(),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().default("gpt-5.2"),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_BILLING_PORTAL_CONFIGURATION_ID: z.string().optional(),
  BILLING_SUCCESS_URL: z.string().default("http://localhost:5173/admin"),
  BILLING_CANCEL_URL: z.string().default("http://localhost:5173/admin"),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().default("us-east-1"),
  S3_ENDPOINT: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  MALWARE_SCAN_URL: z.string().url().optional(),
  MALWARE_SCAN_TOKEN: z.string().optional(),
  SENTRY_DSN: z.string().optional(),
  OTEL_SERVICE_NAME: z.string().default("ibms-api"),
  COOKIE_DOMAIN: z.string().optional(),
  SECURE_COOKIES: booleanFromEnv.default(false),
  MFA_ISSUER: z.string().default("IBMS"),
  WEBAUTHN_RP_ID: z.string().default("localhost"),
  WEBAUTHN_RP_NAME: z.string().default("IBMS"),
  WEBAUTHN_ORIGIN: z.string().default("http://localhost:5173")
});

export const env = envSchema.parse(process.env);
export const isProduction = env.NODE_ENV === "production";

function requireProductionUrl(name: string, value: string) {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${name} must be a valid URL in production.`);
  }
  if (parsed.protocol !== "https:") {
    throw new Error(`${name} must use HTTPS in production.`);
  }
  if (["localhost", "127.0.0.1", "0.0.0.0"].includes(parsed.hostname)) {
    throw new Error(`${name} cannot point to localhost in production.`);
  }
}

function requireProductionValue(name: keyof typeof env) {
  const value = env[name];
  if (!value || String(value).trim() === "") {
    throw new Error(`${name} is required in production.`);
  }
  const normalized = String(value).toLowerCase();
  if (["replace", "yourdomain", "your-domain", "your-provider", "example.com", "user:password@host"].some((fragment) => normalized.includes(fragment))) {
    throw new Error(`${name} still contains a placeholder and must be replaced before production.`);
  }
  if (["sk_test_", "pk_test_", "demo", "admin123!changeme", "test-secret", "local-dev"].some((fragment) => normalized.includes(fragment))) {
    throw new Error(`${name} contains a development, demo, or test value and cannot be used in production.`);
  }
}

if (isProduction) {
  const weakSecretFragments = ["change-before-production", "local-dev", "secret"];
  for (const [name, value] of [
    ["JWT_ACCESS_SECRET", env.JWT_ACCESS_SECRET],
    ["JWT_REFRESH_SECRET", env.JWT_REFRESH_SECRET]
  ] as const) {
    if (weakSecretFragments.some((fragment) => value.toLowerCase().includes(fragment))) {
      throw new Error(`${name} must be replaced with a strong production secret.`);
    }
    if (value.length < 48) {
      throw new Error(`${name} must be at least 48 characters in production.`);
    }
  }

  if (!env.STRIPE_SECRET_KEY) {
    throw new Error("STRIPE_SECRET_KEY is required in production.");
  }
  if (!env.STRIPE_SECRET_KEY.startsWith("sk_live_")) {
    throw new Error("STRIPE_SECRET_KEY must be a Stripe live-mode key in production.");
  }
  if (!env.STRIPE_WEBHOOK_SECRET) {
    throw new Error("STRIPE_WEBHOOK_SECRET is required in production.");
  }
  if (!env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID) {
    throw new Error("STRIPE_BILLING_PORTAL_CONFIGURATION_ID is required in production.");
  }
  if (!env.S3_BUCKET) {
    throw new Error("S3_BUCKET is required in production.");
  }
  if (env.DATABASE_MODE !== "postgres") {
    throw new Error("DATABASE_MODE must be postgres in production.");
  }
  if (env.ENABLE_DEMO_DATA) {
    throw new Error("ENABLE_DEMO_DATA must be false in production.");
  }
  if (env.ALLOW_LOCAL_BILLING) {
    throw new Error("ALLOW_LOCAL_BILLING must be false in production.");
  }
  if (!env.REQUIRE_EMAIL_VERIFICATION) {
    throw new Error("REQUIRE_EMAIL_VERIFICATION=true is required in production.");
  }
  if (!env.REQUIRE_ADMIN_MFA) {
    throw new Error("REQUIRE_ADMIN_MFA=true is required in production.");
  }
  if (!env.REQUIRE_DURABLE_WORKERS) {
    throw new Error("REQUIRE_DURABLE_WORKERS=true is required in production.");
  }
  requireProductionUrl("APP_ORIGIN", env.APP_ORIGIN.split(",")[0]?.trim() ?? "");
  requireProductionUrl("BILLING_SUCCESS_URL", env.BILLING_SUCCESS_URL);
  requireProductionUrl("BILLING_CANCEL_URL", env.BILLING_CANCEL_URL);
  requireProductionUrl("WEBAUTHN_ORIGIN", env.WEBAUTHN_ORIGIN);
  requireProductionUrl("MALWARE_SCAN_URL", env.MALWARE_SCAN_URL ?? "");
  for (const name of ["JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET", "APP_ORIGIN", "BILLING_SUCCESS_URL", "BILLING_CANCEL_URL", "WEBAUTHN_ORIGIN", "SMTP_HOST", "SMTP_USER", "SMTP_PASS", "SUPPORT_EMAIL", "EMAIL_WEBHOOK_SECRET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "MALWARE_SCAN_URL", "MALWARE_SCAN_TOKEN", "SENTRY_DSN", "REDIS_URL", "OPENAI_API_KEY"] as const) {
    requireProductionValue(name);
  }
  for (const name of ["DATABASE_URL", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_BILLING_PORTAL_CONFIGURATION_ID", "COOKIE_DOMAIN", "WEBAUTHN_RP_ID"] as const) {
    requireProductionValue(name);
  }
  if (!env.SECURE_COOKIES) {
    throw new Error("SECURE_COOKIES=true is required in production.");
  }
  if (env.WEBAUTHN_RP_ID === "localhost") {
    throw new Error("WEBAUTHN_RP_ID must be your production frontend domain.");
  }
  const redisUrl = new URL(env.REDIS_URL ?? "");
  if (!["redis:", "rediss:"].includes(redisUrl.protocol)) {
    throw new Error("REDIS_URL must use redis:// or rediss://.");
  }
  if (["localhost", "127.0.0.1", "0.0.0.0"].includes(redisUrl.hostname)) {
    throw new Error("REDIS_URL cannot point to localhost in production.");
  }
  if (!env.DATABASE_URL.includes("connection_limit=") || !env.DATABASE_URL.includes("pool_timeout=")) {
    throw new Error("DATABASE_URL must configure connection_limit and pool_timeout in production.");
  }
}
