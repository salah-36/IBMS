ALTER TABLE "public"."Role" ALTER COLUMN "name" TYPE TEXT USING "name"::text;
ALTER TABLE "public"."UserInvitation" ALTER COLUMN "roleName" TYPE TEXT USING "roleName"::text;
ALTER TABLE "public"."SubscriptionPlan" ADD COLUMN "stripeMonthlyPriceId" TEXT;
ALTER TABLE "public"."SubscriptionPlan" ADD COLUMN "stripeAnnualPriceId" TEXT;

CREATE TYPE "public"."BillingInvoiceStatus" AS ENUM ('DRAFT', 'OPEN', 'PAID', 'FAILED', 'VOID');
CREATE TYPE "public"."PaymentMethodStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'REMOVED');
CREATE TYPE "public"."EmailStatus" AS ENUM ('QUEUED', 'SENT', 'FAILED', 'BOUNCED');
CREATE TYPE "public"."JobStatus" AS ENUM ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED');
CREATE TYPE "public"."JobType" AS ENUM ('EMAIL', 'PDF', 'REPORT', 'AI', 'EXPORT', 'NOTIFICATION');
CREATE TYPE "public"."SecurityFactorStatus" AS ENUM ('PENDING', 'ACTIVE', 'DISABLED');
CREATE TYPE "public"."SsoProvider" AS ENUM ('GOOGLE', 'MICROSOFT', 'SAML');
CREATE TYPE "public"."AccountType" AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE');
CREATE TYPE "public"."JournalEntryStatus" AS ENUM ('DRAFT', 'POSTED', 'VOID');
CREATE TYPE "public"."ReconciliationStatus" AS ENUM ('OPEN', 'RECONCILED', 'EXCEPTION');
CREATE TYPE "public"."InventoryTransferStatus" AS ENUM ('DRAFT', 'IN_TRANSIT', 'COMPLETED', 'CANCELLED');
CREATE TYPE "public"."CycleCountStatus" AS ENUM ('PLANNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');
CREATE TYPE "public"."ApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');
CREATE TYPE "public"."StorageScanStatus" AS ENUM ('PENDING', 'CLEAN', 'QUARANTINED', 'FAILED');

ALTER TABLE "public"."FileAsset" ADD COLUMN "scanStatus" "public"."StorageScanStatus" NOT NULL DEFAULT 'PENDING';
ALTER TABLE "public"."FileAsset" ADD COLUMN "scanDetails" JSONB;
ALTER TABLE "public"."FileAsset" ADD COLUMN "signedUrlExpiresAt" TIMESTAMP(3);

CREATE TABLE "public"."MfaFactor" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "label" TEXT NOT NULL DEFAULT 'Authenticator app',
    "secretHash" TEXT NOT NULL,
    "status" "public"."SecurityFactorStatus" NOT NULL DEFAULT 'PENDING',
    "enabledAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MfaFactor_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."RecoveryCode" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RecoveryCode_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."PasskeyCredential" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "credentialId" TEXT NOT NULL,
    "publicKey" TEXT NOT NULL,
    "counter" INTEGER NOT NULL DEFAULT 0,
    "transports" JSONB,
    "deviceName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),
    CONSTRAINT "PasskeyCredential_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."SsoIdentity" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" "public"."SsoProvider" NOT NULL,
    "providerUserId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastLoginAt" TIMESTAMP(3),
    CONSTRAINT "SsoIdentity_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."BillingInvoice" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "subscriptionId" TEXT,
    "externalInvoiceId" TEXT,
    "number" TEXT NOT NULL,
    "status" "public"."BillingInvoiceStatus" NOT NULL DEFAULT 'OPEN',
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "amountDue" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "amountPaid" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "hostedUrl" TEXT,
    "pdfUrl" TEXT,
    "dueAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "failedAt" TIMESTAMP(3),
    "failureReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BillingInvoice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."PaymentMethodRecord" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "externalPaymentMethodId" TEXT,
    "brand" TEXT,
    "last4" TEXT,
    "expMonth" INTEGER,
    "expYear" INTEGER,
    "status" "public"."PaymentMethodStatus" NOT NULL DEFAULT 'ACTIVE',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PaymentMethodRecord_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."BillingEvent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT,
    "provider" TEXT NOT NULL DEFAULT 'stripe',
    "eventType" TEXT NOT NULL,
    "externalEventId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PROCESSED',
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BillingEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."EmailMessage" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT,
    "recipientUserId" TEXT,
    "to" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "template" TEXT NOT NULL,
    "status" "public"."EmailStatus" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "provider" TEXT,
    "providerMessageId" TEXT,
    "lastError" TEXT,
    "sentAt" TIMESTAMP(3),
    "bouncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmailMessage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."JobRecord" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT,
    "type" "public"."JobType" NOT NULL,
    "name" TEXT NOT NULL,
    "status" "public"."JobStatus" NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "payload" JSONB NOT NULL,
    "result" JSONB,
    "lastError" TEXT,
    "scheduledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "JobRecord_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."Account" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "public"."AccountType" NOT NULL,
    "parentId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."JournalEntry" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "entryNumber" TEXT NOT NULL,
    "status" "public"."JournalEntryStatus" NOT NULL DEFAULT 'DRAFT',
    "entryDate" TIMESTAMP(3) NOT NULL,
    "memo" TEXT,
    "postedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "JournalEntry_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."JournalLine" (
    "id" TEXT NOT NULL,
    "journalEntryId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "description" TEXT,
    "debit" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "credit" DECIMAL(12,2) NOT NULL DEFAULT 0,
    CONSTRAINT "JournalLine_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."Reconciliation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "statementDate" TIMESTAMP(3) NOT NULL,
    "statementBalance" DECIMAL(12,2) NOT NULL,
    "systemBalance" DECIMAL(12,2) NOT NULL,
    "difference" DECIMAL(12,2) NOT NULL,
    "status" "public"."ReconciliationStatus" NOT NULL DEFAULT 'OPEN',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Reconciliation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."AccountingPeriod" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "status" "public"."WorkflowStatus" NOT NULL DEFAULT 'PENDING',
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AccountingPeriod_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."Warehouse" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Warehouse_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."BinLocation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BinLocation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."InventoryBalance" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "binId" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "averageCost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InventoryBalance_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."InventoryTransfer" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "fromWarehouseId" TEXT NOT NULL,
    "toWarehouseId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "status" "public"."InventoryTransferStatus" NOT NULL DEFAULT 'DRAFT',
    "reference" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    CONSTRAINT "InventoryTransfer_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."CycleCount" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "status" "public"."CycleCountStatus" NOT NULL DEFAULT 'PLANNED',
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CycleCount_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."CustomerTask" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "customerId" TEXT,
    "ownerId" TEXT,
    "title" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" "public"."WorkflowStatus" NOT NULL DEFAULT 'PENDING',
    "dueAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CustomerTask_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."AiGovernancePolicy" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "monthlyBudget" DECIMAL(12,2) NOT NULL DEFAULT 25,
    "monthlyTokenQuota" INTEGER NOT NULL DEFAULT 100000,
    "requireApprovalForBulk" BOOLEAN NOT NULL DEFAULT true,
    "requireApprovalForHighImpact" BOOLEAN NOT NULL DEFAULT true,
    "alertEmail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiGovernancePolicy_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."AiPromptAudit" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "actorUserId" TEXT,
    "feature" TEXT NOT NULL,
    "promptHash" TEXT NOT NULL,
    "promptPreview" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "outputSummary" TEXT,
    "estimatedCost" DECIMAL(12,6) NOT NULL DEFAULT 0,
    "approvedRequestId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiPromptAudit_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "public"."ApprovalRequest" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "requestedById" TEXT,
    "action" TEXT NOT NULL,
    "riskLevel" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "public"."ApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ApprovalRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PasskeyCredential_organizationId_credentialId_key" ON "public"."PasskeyCredential"("organizationId", "credentialId");
CREATE UNIQUE INDEX "SsoIdentity_organizationId_provider_providerUserId_key" ON "public"."SsoIdentity"("organizationId", "provider", "providerUserId");
CREATE UNIQUE INDEX "BillingInvoice_organizationId_number_key" ON "public"."BillingInvoice"("organizationId", "number");
CREATE UNIQUE INDEX "BillingInvoice_externalInvoiceId_key" ON "public"."BillingInvoice"("externalInvoiceId");
CREATE UNIQUE INDEX "PaymentMethodRecord_externalPaymentMethodId_key" ON "public"."PaymentMethodRecord"("externalPaymentMethodId");
CREATE UNIQUE INDEX "BillingEvent_externalEventId_key" ON "public"."BillingEvent"("externalEventId");
CREATE UNIQUE INDEX "Account_organizationId_code_key" ON "public"."Account"("organizationId", "code");
CREATE UNIQUE INDEX "JournalEntry_organizationId_entryNumber_key" ON "public"."JournalEntry"("organizationId", "entryNumber");
CREATE UNIQUE INDEX "AccountingPeriod_organizationId_name_key" ON "public"."AccountingPeriod"("organizationId", "name");
CREATE UNIQUE INDEX "Warehouse_organizationId_code_key" ON "public"."Warehouse"("organizationId", "code");
CREATE UNIQUE INDEX "BinLocation_warehouseId_code_key" ON "public"."BinLocation"("warehouseId", "code");
CREATE UNIQUE INDEX "InventoryBalance_productId_warehouseId_binId_key" ON "public"."InventoryBalance"("productId", "warehouseId", "binId");
CREATE UNIQUE INDEX "AiGovernancePolicy_organizationId_key" ON "public"."AiGovernancePolicy"("organizationId");

CREATE INDEX "MfaFactor_organizationId_status_idx" ON "public"."MfaFactor"("organizationId", "status");
CREATE INDEX "MfaFactor_userId_status_idx" ON "public"."MfaFactor"("userId", "status");
CREATE INDEX "RecoveryCode_userId_usedAt_idx" ON "public"."RecoveryCode"("userId", "usedAt");
CREATE INDEX "PasskeyCredential_userId_createdAt_idx" ON "public"."PasskeyCredential"("userId", "createdAt");
CREATE INDEX "SsoIdentity_organizationId_email_idx" ON "public"."SsoIdentity"("organizationId", "email");
CREATE INDEX "BillingInvoice_organizationId_status_idx" ON "public"."BillingInvoice"("organizationId", "status");
CREATE INDEX "BillingInvoice_dueAt_idx" ON "public"."BillingInvoice"("dueAt");
CREATE INDEX "PaymentMethodRecord_organizationId_status_idx" ON "public"."PaymentMethodRecord"("organizationId", "status");
CREATE INDEX "BillingEvent_organizationId_createdAt_idx" ON "public"."BillingEvent"("organizationId", "createdAt");
CREATE INDEX "BillingEvent_eventType_createdAt_idx" ON "public"."BillingEvent"("eventType", "createdAt");
CREATE INDEX "EmailMessage_organizationId_status_idx" ON "public"."EmailMessage"("organizationId", "status");
CREATE INDEX "EmailMessage_to_createdAt_idx" ON "public"."EmailMessage"("to", "createdAt");
CREATE INDEX "JobRecord_organizationId_status_idx" ON "public"."JobRecord"("organizationId", "status");
CREATE INDEX "JobRecord_type_scheduledAt_idx" ON "public"."JobRecord"("type", "scheduledAt");
CREATE INDEX "Account_organizationId_type_idx" ON "public"."Account"("organizationId", "type");
CREATE INDEX "JournalEntry_organizationId_entryDate_idx" ON "public"."JournalEntry"("organizationId", "entryDate");
CREATE INDEX "JournalEntry_organizationId_status_idx" ON "public"."JournalEntry"("organizationId", "status");
CREATE INDEX "JournalLine_accountId_idx" ON "public"."JournalLine"("accountId");
CREATE INDEX "Reconciliation_organizationId_status_idx" ON "public"."Reconciliation"("organizationId", "status");
CREATE INDEX "Reconciliation_accountId_statementDate_idx" ON "public"."Reconciliation"("accountId", "statementDate");
CREATE INDEX "AccountingPeriod_organizationId_status_idx" ON "public"."AccountingPeriod"("organizationId", "status");
CREATE INDEX "BinLocation_organizationId_idx" ON "public"."BinLocation"("organizationId");
CREATE INDEX "InventoryBalance_organizationId_warehouseId_idx" ON "public"."InventoryBalance"("organizationId", "warehouseId");
CREATE INDEX "InventoryTransfer_organizationId_status_idx" ON "public"."InventoryTransfer"("organizationId", "status");
CREATE INDEX "InventoryTransfer_productId_createdAt_idx" ON "public"."InventoryTransfer"("productId", "createdAt");
CREATE INDEX "CycleCount_organizationId_status_idx" ON "public"."CycleCount"("organizationId", "status");
CREATE INDEX "CycleCount_warehouseId_scheduledAt_idx" ON "public"."CycleCount"("warehouseId", "scheduledAt");
CREATE INDEX "CustomerTask_organizationId_status_idx" ON "public"."CustomerTask"("organizationId", "status");
CREATE INDEX "CustomerTask_ownerId_dueAt_idx" ON "public"."CustomerTask"("ownerId", "dueAt");
CREATE INDEX "AiPromptAudit_organizationId_createdAt_idx" ON "public"."AiPromptAudit"("organizationId", "createdAt");
CREATE INDEX "AiPromptAudit_feature_createdAt_idx" ON "public"."AiPromptAudit"("feature", "createdAt");
CREATE INDEX "ApprovalRequest_organizationId_status_idx" ON "public"."ApprovalRequest"("organizationId", "status");
CREATE INDEX "ApprovalRequest_action_createdAt_idx" ON "public"."ApprovalRequest"("action", "createdAt");

ALTER TABLE "public"."MfaFactor" ADD CONSTRAINT "MfaFactor_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."MfaFactor" ADD CONSTRAINT "MfaFactor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."RecoveryCode" ADD CONSTRAINT "RecoveryCode_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."RecoveryCode" ADD CONSTRAINT "RecoveryCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."PasskeyCredential" ADD CONSTRAINT "PasskeyCredential_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."PasskeyCredential" ADD CONSTRAINT "PasskeyCredential_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."SsoIdentity" ADD CONSTRAINT "SsoIdentity_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."SsoIdentity" ADD CONSTRAINT "SsoIdentity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."BillingInvoice" ADD CONSTRAINT "BillingInvoice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."BillingInvoice" ADD CONSTRAINT "BillingInvoice_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "public"."Subscription"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "public"."PaymentMethodRecord" ADD CONSTRAINT "PaymentMethodRecord_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."BillingEvent" ADD CONSTRAINT "BillingEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "public"."EmailMessage" ADD CONSTRAINT "EmailMessage_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "public"."EmailMessage" ADD CONSTRAINT "EmailMessage_recipientUserId_fkey" FOREIGN KEY ("recipientUserId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "public"."JobRecord" ADD CONSTRAINT "JobRecord_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."Account" ADD CONSTRAINT "Account_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."Account" ADD CONSTRAINT "Account_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "public"."Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "public"."JournalEntry" ADD CONSTRAINT "JournalEntry_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."JournalLine" ADD CONSTRAINT "JournalLine_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "public"."JournalEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."JournalLine" ADD CONSTRAINT "JournalLine_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "public"."Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "public"."Reconciliation" ADD CONSTRAINT "Reconciliation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."Reconciliation" ADD CONSTRAINT "Reconciliation_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "public"."Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "public"."AccountingPeriod" ADD CONSTRAINT "AccountingPeriod_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."Warehouse" ADD CONSTRAINT "Warehouse_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."BinLocation" ADD CONSTRAINT "BinLocation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."BinLocation" ADD CONSTRAINT "BinLocation_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "public"."Warehouse"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."InventoryBalance" ADD CONSTRAINT "InventoryBalance_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."InventoryBalance" ADD CONSTRAINT "InventoryBalance_productId_fkey" FOREIGN KEY ("productId") REFERENCES "public"."Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."InventoryBalance" ADD CONSTRAINT "InventoryBalance_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "public"."Warehouse"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."InventoryBalance" ADD CONSTRAINT "InventoryBalance_binId_fkey" FOREIGN KEY ("binId") REFERENCES "public"."BinLocation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "public"."InventoryTransfer" ADD CONSTRAINT "InventoryTransfer_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."InventoryTransfer" ADD CONSTRAINT "InventoryTransfer_productId_fkey" FOREIGN KEY ("productId") REFERENCES "public"."Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."CycleCount" ADD CONSTRAINT "CycleCount_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."CycleCount" ADD CONSTRAINT "CycleCount_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "public"."Warehouse"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."CustomerTask" ADD CONSTRAINT "CustomerTask_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."CustomerTask" ADD CONSTRAINT "CustomerTask_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "public"."Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."CustomerTask" ADD CONSTRAINT "CustomerTask_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "public"."AiGovernancePolicy" ADD CONSTRAINT "AiGovernancePolicy_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."AiPromptAudit" ADD CONSTRAINT "AiPromptAudit_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."AiPromptAudit" ADD CONSTRAINT "AiPromptAudit_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "public"."ApprovalRequest" ADD CONSTRAINT "ApprovalRequest_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "public"."Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."ApprovalRequest" ADD CONSTRAINT "ApprovalRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
