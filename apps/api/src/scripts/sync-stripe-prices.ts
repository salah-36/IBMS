import Stripe from "stripe";
import type { PrismaClient } from "@prisma/client";

type CatalogInterval = "monthly" | "quarterly" | "annual";

const intervalConfiguration: Record<CatalogInterval, { interval: "month" | "year"; intervalCount: number }> = {
  monthly: { interval: "month", intervalCount: 1 },
  quarterly: { interval: "month", intervalCount: 3 },
  annual: { interval: "year", intervalCount: 1 }
};
let prismaClient: PrismaClient | undefined;

function toCents(value: { toString(): string }) {
  return Math.round(Number(value.toString()) * 100);
}

async function resolveProduct(stripe: Stripe, plan: { code: string; name: string; description: string | null }) {
  const products = await stripe.products.list({ active: true, limit: 100 });
  const existing = products.data.find((product) => product.metadata.ibmsPlanCode === plan.code);
  if (existing) {
    return stripe.products.update(existing.id, {
      name: plan.name,
      description: plan.description ?? undefined,
      metadata: { ...existing.metadata, ibmsPlanCode: plan.code }
    });
  }
  return stripe.products.create({
    name: plan.name,
    description: plan.description ?? undefined,
    metadata: { ibmsPlanCode: plan.code }
  });
}

async function resolvePrice(
  stripe: Stripe,
  productId: string,
  interval: CatalogInterval,
  currency: string,
  amount: number,
  existingPriceId?: string | null
) {
  if (existingPriceId) {
    const existing = await stripe.prices.retrieve(existingPriceId);
    const recurring = existing.recurring;
    if (
      existing.active
      && existing.product === productId
      && existing.currency.toUpperCase() === currency.toUpperCase()
      && existing.unit_amount === amount
      && recurring?.interval === intervalConfiguration[interval].interval
      && recurring.interval_count === intervalConfiguration[interval].intervalCount
    ) {
      return existing;
    }
    if (existing.active) await stripe.prices.update(existing.id, { active: false });
  }

  const prices = await stripe.prices.list({ product: productId, active: true, limit: 100 });
  const reusable = prices.data.find((price) => (
    price.metadata.ibmsBillingInterval === interval
    && price.currency.toUpperCase() === currency.toUpperCase()
    && price.unit_amount === amount
    && price.recurring?.interval === intervalConfiguration[interval].interval
    && price.recurring.interval_count === intervalConfiguration[interval].intervalCount
  ));
  if (reusable) return reusable;

  return stripe.prices.create({
    product: productId,
    currency: currency.toLowerCase(),
    unit_amount: amount,
    recurring: intervalConfiguration[interval],
    metadata: { ibmsBillingInterval: interval }
  });
}

async function main() {
  // Catalog setup can run before a portal configuration id exists; runtime production validation still requires it.
  process.env.NODE_ENV = "development";
  const [{ prisma }, { env }] = await Promise.all([import("../config/prisma.js"), import("../config/env.js")]);
  prismaClient = prisma;
  if (!env.STRIPE_SECRET_KEY) throw new Error("STRIPE_SECRET_KEY is required to synchronize the Stripe billing catalog.");
  const stripe = new Stripe(env.STRIPE_SECRET_KEY);
  const plans = await prisma.subscriptionPlan.findMany({ where: { isActive: true }, orderBy: { code: "asc" } });
  if (!plans.length) throw new Error("No active subscription plans exist. Run the production-safe database seed first.");

  const portalProducts: Array<{ product: string; prices: string[] }> = [];
  for (const plan of plans) {
    const product = await resolveProduct(stripe, plan);
    const monthly = await resolvePrice(stripe, product.id, "monthly", plan.currency, toCents(plan.monthlyPrice), plan.stripeMonthlyPriceId);
    const quarterly = await resolvePrice(stripe, product.id, "quarterly", plan.currency, toCents(plan.quarterlyPrice), plan.stripeQuarterlyPriceId);
    const annual = await resolvePrice(stripe, product.id, "annual", plan.currency, toCents(plan.annualPrice), plan.stripeAnnualPriceId);

    await prisma.subscriptionPlan.update({
      where: { id: plan.id },
      data: {
        stripeMonthlyPriceId: monthly.id,
        stripeQuarterlyPriceId: quarterly.id,
        stripeAnnualPriceId: annual.id
      }
    });
    portalProducts.push({ product: product.id, prices: [monthly.id, quarterly.id, annual.id] });
    console.log(`[billing] synchronized ${plan.code}: ${monthly.id}, ${quarterly.id}, ${annual.id}`);
  }

  const configuration = env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID
    ? await stripe.billingPortal.configurations.update(env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID, {
        features: {
          customer_update: { enabled: true, allowed_updates: ["email", "address"] },
          invoice_history: { enabled: true },
          payment_method_update: { enabled: true },
          subscription_cancel: { enabled: true, mode: "at_period_end" },
          subscription_update: { enabled: true, default_allowed_updates: ["price"], products: portalProducts, proration_behavior: "create_prorations" }
        }
      })
    : await stripe.billingPortal.configurations.create({
        business_profile: { headline: "Manage your IBMS subscription" },
        features: {
          customer_update: { enabled: true, allowed_updates: ["email", "address"] },
          invoice_history: { enabled: true },
          payment_method_update: { enabled: true },
          subscription_cancel: { enabled: true, mode: "at_period_end" },
          subscription_update: { enabled: true, default_allowed_updates: ["price"], products: portalProducts, proration_behavior: "create_prorations" }
        }
      });

  console.log(`[billing] Stripe Billing Portal configuration: ${configuration.id}`);
  console.log("[billing] Set STRIPE_BILLING_PORTAL_CONFIGURATION_ID to this value in every production environment.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prismaClient?.$disconnect());
