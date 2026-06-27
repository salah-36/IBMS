# Intelligent Business Management System

IBMS is a modular ERP-style SaaS platform for SMEs. It includes authentication, role-based access control, CRM, inventory, sales, invoicing, accounting, employees, notifications, workflows, reporting, and AI-assisted business insights.

## Stack

- Frontend: React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, Recharts, Lucide icons
- Internationalization: English, French, Arabic RTL, Spanish, user-level locale/date/timezone preferences, and USD/EUR/MAD/GBP formatting
- Backend: Node.js, Express 5, TypeScript, Prisma ORM, PostgreSQL/PGlite
- Security: JWT access tokens, refresh-token sessions, bcrypt, TOTP MFA, recovery codes, passkey credential metadata, Helmet, CORS allow-list, rate limiting, Zod validation, RBAC, audit logging
- SaaS admin: tenant settings, invitations, custom roles, secure file assets, Stripe subscriptions with monthly/quarterly/annual terms, billing records, data export, admin telemetry
- AI: deterministic analytics plus optional OpenAI Responses API integration, prompt audit logging, governance policy, usage/cost tracking, and approval queue
- Storage and observability: S3-compatible production object storage, signed download URLs, external malware-scanning integration, JSON logs, request IDs, and Sentry capture
- DevOps: Docker Compose for local Postgres, Prisma migrations, backup/restore scripts, GitHub Actions CI

## Folder Structure

```text
.
|-- apps/
|   |-- api/
|   |   |-- prisma/
|   |   |   |-- migrations/
|   |   |   |-- schema.prisma
|   |   |   `-- seed.ts
|   |   `-- src/
|   |       |-- config/
|   |       |-- lib/
|   |       |-- middleware/
|   |       |-- modules/
|   |       `-- services/
|   `-- web/
|       `-- src/
|           |-- components/
|           |-- lib/
|           |-- pages/
|           |-- state/
|           `-- test/
|-- docs/
|-- scripts/
|-- docker-compose.yml
`-- package.json
```

## Local Setup

```bash
npm install
copy .env.example .env
docker compose up -d postgres
npm run db:deploy -w apps/api
npm run db:seed -w apps/api
npm run dev
```

Open the app at `http://localhost:5173`, create your organization, and verify the owner email. The normal seed command only creates production-safe reference data. Optional demo data is isolated behind `npm run db:seed:demo` and must never be used for a customer deployment.

For the Windows desktop-style launcher, use `IBMS_APPLICATION.ps1` or the matching `.bat` file. It starts the API on port 4000, starts the Vite web app on port 5173, and opens the UI as an app window.

For a local business-system setup, use `INSTALL_IBMS_SYSTEM.bat`. It registers startup behavior, runs the API and web services in the background, and lets you open IBMS normally at `http://localhost:5173/login`.

For the PC-style system window, use `OPEN_IBMS_SYSTEM_WINDOW.bat` or the `IBMS System Window` Desktop shortcut. It opens without browser tabs or an address bar.

## Key Commands

```bash
npm run dev
npm run build
npm run typecheck
npm test
npm run test:e2e
npm run test:e2e:i18n
npm run db:backup
npm run db:restore
npm run db:deploy -w apps/api
npm run db:seed -w apps/api
START_IBMS_SYSTEM.bat
OPEN_IBMS_SYSTEM_WINDOW.bat
CHECK_IBMS_SYSTEM.bat
STOP_IBMS_SYSTEM.bat
```

## Environment

Use `.env.example` as the source of truth. Required production values:

- `NODE_ENV=production`
- `DATABASE_MODE=postgres`
- `DATABASE_URL`
- `JWT_ACCESS_SECRET`
- `JWT_REFRESH_SECRET`
- `REQUIRE_EMAIL_VERIFICATION=true`
- `ENABLE_DEMO_DATA=false`
- `ALLOW_LOCAL_BILLING=false`
- `APP_ORIGIN`
- SMTP settings for real email delivery
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and `STRIPE_BILLING_PORTAL_CONFIGURATION_ID` for production billing
- `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, and `S3_SECRET_ACCESS_KEY` for production object storage
- `MALWARE_SCAN_URL` and `MALWARE_SCAN_TOKEN` for production file scanning
- `SENTRY_DSN` for production error tracking
- `OPENAI_API_KEY` if AI-generated summaries are enabled

Production rejects weak JWT secrets. Use a secrets manager for all credentials.

Before every public deployment, run `npm run production:validate`. The deployment script runs this automatically and refuses placeholder values, local URLs, demo mode, local billing, or skipped authenticated verification.

After migrations and the production-safe seed, run `npm run billing:sync-stripe-prices` with the target PostgreSQL and Stripe credentials. It creates or reuses each plan's USD monthly ($25), quarterly ($70), and annual ($235) recurring Prices, stores their Price IDs, and creates or updates the Billing Portal configuration. Set the printed portal configuration ID before starting the production API.

## Testing

- API integration tests cover health checks, registration, login, protected routes, HttpOnly refresh-cookie rotation, token-reuse theft protection, logout revocation, password reset, account lockout, employee RBAC/privacy, invitations, secure files, invoice PDF storage, complete sales flow, payroll validation, billing, MFA, job records, CRM follow-ups, accounting accounts, warehouses, and AI governance.
- Frontend tests cover API error handling, form normalization, protected routes, secure session logout, confirmation dialogs, toast feedback, and currency precision.
- Internationalization tests cover language switching, Arabic RTL, currency/date formatting, and local preference restoration. API tests verify validated database preference persistence.
- E2E smoke tests use the installed Chrome/Edge browser through Playwright Core and exercise login plus the primary app routes.

## Documentation

- [Architecture](docs/architecture.md)
- [API Routes](docs/api.md)
- [Database ERD](docs/erd.md)
- [Local System Mode](docs/local-system-mode.md)
- [Production Deployment](docs/production-deployment.md)
- [Put This Dashboard Online](docs/site-web-launch.md)
- [Production Launch Report](docs/production-launch-report.md)
- [Public Customer Readiness Report - June 9, 2026](docs/public-customer-readiness-2026-06-09.md)
- [Production Audit](docs/production-readiness-audit.md)
- [June 2026 Remediation Report](docs/remediation-report-2026-06-08.md)
- [Operations Guide](docs/operations.md)
- [Security Checklist](docs/security-checklist.md)
- [Admin Guide](docs/admin-guide.md)
- [User Guide](docs/user-guide.md)
- [Internationalization and Multi-Currency](docs/internationalization.md)
- [Accounting and Tax Limitations](docs/accounting-tax-limitations.md)

## Deployment Summary

1. Build immutable API and web artifacts in CI.
2. Run `npm run typecheck`, `npm test`, and `npm run build`.
3. Apply migrations with `npm run db:deploy -w apps/api`.
4. Deploy the API to ECS/Fargate, Kubernetes, or another container platform.
5. Deploy the web app to S3/CloudFront, Nginx, or a static hosting platform.
6. Configure HTTPS, CORS, backups, log aggregation, alerting, and secret rotation.

The current architecture is a modular monolith. That is intentional for the first commercial release: it keeps operations simple while preserving boundaries that can later be split into billing, notifications, AI analytics, and reporting services.
