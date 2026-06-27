ALTER TYPE "public"."SubscriptionStatus" ADD VALUE IF NOT EXISTS 'INCOMPLETE';

CREATE TYPE "public"."BillingInterval" AS ENUM ('monthly', 'quarterly', 'annual');

ALTER TABLE "public"."SubscriptionPlan"
ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'USD',
ADD COLUMN "quarterlyPrice" DECIMAL(12,2) NOT NULL DEFAULT 70,
ADD COLUMN "stripeQuarterlyPriceId" TEXT;

ALTER TABLE "public"."Subscription"
ADD COLUMN "billingInterval" "public"."BillingInterval" NOT NULL DEFAULT 'monthly';

UPDATE "public"."SubscriptionPlan"
SET "monthlyPrice" = 25,
    "quarterlyPrice" = 70,
    "annualPrice" = 235;

CREATE UNIQUE INDEX "SubscriptionPlan_stripeMonthlyPriceId_key" ON "public"."SubscriptionPlan"("stripeMonthlyPriceId");
CREATE UNIQUE INDEX "SubscriptionPlan_stripeQuarterlyPriceId_key" ON "public"."SubscriptionPlan"("stripeQuarterlyPriceId");
CREATE UNIQUE INDEX "SubscriptionPlan_stripeAnnualPriceId_key" ON "public"."SubscriptionPlan"("stripeAnnualPriceId");
CREATE UNIQUE INDEX "Subscription_externalSubscriptionId_key" ON "public"."Subscription"("externalSubscriptionId");
CREATE UNIQUE INDEX "Subscription_organizationId_key" ON "public"."Subscription"("organizationId");
CREATE INDEX "Subscription_organizationId_billingInterval_idx" ON "public"."Subscription"("organizationId", "billingInterval");
CREATE INDEX "Subscription_externalCustomerId_idx" ON "public"."Subscription"("externalCustomerId");
