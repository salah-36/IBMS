import * as Sentry from "@sentry/node";
import { env } from "../config/env.js";

let initialized = false;

export function initObservability() {
  if (!env.SENTRY_DSN || initialized) return;
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.NODE_ENV,
    tracesSampleRate: env.NODE_ENV === "production" ? 0.1 : 0.02
  });
  initialized = true;
}

export function captureException(error: unknown, context: Record<string, unknown>) {
  if (!initialized) return;
  Sentry.withScope((scope) => {
    for (const [key, value] of Object.entries(context)) {
      scope.setExtra(key, value);
    }
    Sentry.captureException(error);
  });
}
