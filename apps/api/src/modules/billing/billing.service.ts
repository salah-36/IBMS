import Stripe from "stripe";
import { BillingInterval, Prisma, SubscriptionStatus, type SubscriptionPlan } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { env, isProduction } from "../../config/env.js";
import { ApiError } from "../../lib/errors.js";
import { recordAuditLog, type AuditContext } from "../../services/audit.service.js";
import type { z } from "zod";
import { webhookEventSchema, type subscriptionChangeSchema } from "./billing.schemas.js";

const stripe = env.STRIPE_SECRET_KEY ? new Stripe(env.STRIPE_SECRET_KEY) : null;
const activeSubscriptionStatuses: SubscriptionStatus[] = ["ACTIVE", "TRIALING", "PAST_DUE", "INCOMPLETE"];
const intervalMonths: Record<BillingInterval, number> = { monthly: 1, quarterly: 3, annual: 12 };

function fromCents(value: unknown) {
  return Number(value ?? 0) / 100;
}

function billingNumber(prefix = "BILL") {
  return `${prefix}-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

function toJson(value: unknown) {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function addInterval(start: Date, interval: BillingInterval) {
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + intervalMonths[interval]);
  return end;
}

function planPrice(plan: SubscriptionPlan, interval: BillingInterval) {
  if (interval === "quarterly") return { amount: plan.quarterlyPrice, stripePriceId: plan.stripeQuarterlyPriceId };
  if (interval === "annual") return { amount: plan.annualPrice, stripePriceId: plan.stripeAnnualPriceId };
  return { amount: plan.monthlyPrice, stripePriceId: plan.stripeMonthlyPriceId };
}

function stripeSubscriptionStatus(value: unknown, eventType: string): SubscriptionStatus {
  const status = typeof value === "string" ? value : "";
  if (eventType === "customer.subscription.deleted" || status === "canceled") return "CANCELLED";
  if (status === "trialing") return "TRIALING";
  if (["past_due", "unpaid", "paused"].includes(status)) return "PAST_DUE";
  if (["incomplete", "incomplete_expired"].includes(status)) return "INCOMPLETE";
  if (status === "active") return "ACTIVE";
  return "INCOMPLETE";
}

function objectMetadata(object: Record<string, unknown>) {
  return typeof object.metadata === "object" && object.metadata ? object.metadata as Record<string, unknown> : {};
}

function nestedString(object: Record<string, unknown>, key: string) {
  return typeof object[key] === "string" ? String(object[key]) : undefined;
}

function nestedId(object: Record<string, unknown>, key: string) {
  const value = object[key];
  if (typeof value === "string") return value;
  if (typeof value === "object" && value && typeof (value as Record<string, unknown>).id === "string") {
    return String((value as Record<string, unknown>).id);
  }
  return undefined;
}

function externalSubscriptionId(object: Record<string, unknown>, eventType?: string) {
  const parent = typeof object.parent === "object" && object.parent ? object.parent as Record<string, unknown> : {};
  const subscriptionDetails = typeof parent.subscription_details === "object" && parent.subscription_details
    ? parent.subscription_details as Record<string, unknown>
    : {};
  return nestedId(object, "subscription")
    ?? nestedId(subscriptionDetails, "subscription")
    ?? (eventType?.startsWith("customer.subscription.") ? nestedId(object, "id") : undefined);
}

function readPriceId(object: Record<string, unknown>) {
  const items = typeof object.items === "object" && object.items ? object.items as Record<string, unknown> : undefined;
  const itemData = Array.isArray(items?.data) ? items.data : [];
  const firstItem = itemData[0] && typeof itemData[0] === "object" ? itemData[0] as Record<string, unknown> : undefined;
  const price = firstItem && typeof firstItem.price === "object" && firstItem.price ? firstItem.price as Record<string, unknown> : undefined;
  return nestedString(price ?? {}, "id");
}

function readPeriod(object: Record<string, unknown>, key: "current_period_start" | "current_period_end") {
  if (typeof object[key] === "number") return new Date(object[key] * 1000);
  const items = typeof object.items === "object" && object.items ? object.items as Record<string, unknown> : undefined;
  const itemData = Array.isArray(items?.data) ? items.data : [];
  const firstItem = itemData[0] && typeof itemData[0] === "object" ? itemData[0] as Record<string, unknown> : undefined;
  return firstItem && typeof firstItem[key] === "number" ? new Date(firstItem[key] * 1000) : undefined;
}

async function getOrganization(organizationId: string) {
  const organization = await prisma.organization.findUnique({ where: { id: organizationId } });
  if (!organization) throw new ApiError(404, "Organization not found");
  return organization;
}

async function findPlanAndInterval(object: Record<string, unknown>) {
  const metadata = objectMetadata(object);
  const planCode = typeof metadata.planCode === "string" ? metadata.planCode : undefined;
  const metadataInterval = ["monthly", "quarterly", "annual"].includes(String(metadata.interval))
    ? String(metadata.interval) as BillingInterval
    : undefined;
  if (planCode) {
    const plan = await prisma.subscriptionPlan.findUnique({ where: { code: planCode } });
    if (plan && metadataInterval) return { plan, interval: metadataInterval };
  }

  const priceId = readPriceId(object);
  if (!priceId) return null;
  const plan = await prisma.subscriptionPlan.findFirst({
    where: {
      OR: [
        { stripeMonthlyPriceId: priceId },
        { stripeQuarterlyPriceId: priceId },
        { stripeAnnualPriceId: priceId }
      ]
    }
  });
  if (!plan) return null;
  const interval: BillingInterval = plan.stripeQuarterlyPriceId === priceId ? "quarterly"
    : plan.stripeAnnualPriceId === priceId ? "annual"
    : "monthly";
  return { plan, interval };
}

async function resolveOrganizationId(object: Record<string, unknown>, eventType: string) {
  const metadata = objectMetadata(object);
  if (typeof metadata.organizationId === "string") return metadata.organizationId;
  const subscriptionDetails = typeof object.subscription_details === "object" && object.subscription_details
    ? object.subscription_details as Record<string, unknown>
    : {};
  const detailMetadata = objectMetadata(subscriptionDetails);
  if (typeof detailMetadata.organizationId === "string") return detailMetadata.organizationId;

  const subscriptionId = externalSubscriptionId(object, eventType);
  const externalCustomerId = nestedId(object, "customer");
  if (!subscriptionId && !externalCustomerId) return undefined;
  const known = await prisma.subscription.findFirst({
    where: {
      OR: [
        ...(subscriptionId ? [{ externalSubscriptionId: subscriptionId }] : []),
        ...(externalCustomerId ? [{ externalCustomerId }] : [])
      ]
    }
  });
  return known?.organizationId;
}

async function upsertStripeInvoice(organizationId: string, object: Record<string, unknown>, status: "PAID" | "FAILED") {
  const externalInvoiceId = nestedId(object, "id");
  const subscriptionId = externalSubscriptionId(object);
  const subscription = subscriptionId
    ? await prisma.subscription.findUnique({ where: { externalSubscriptionId: subscriptionId } })
    : await prisma.subscription.findUnique({ where: { organizationId } });
  const data = {
    organizationId,
    subscriptionId: subscription?.id,
    number: nestedString(object, "number") ?? billingNumber(status === "PAID" ? "STRIPE" : "FAIL"),
    status,
    currency: nestedString(object, "currency")?.toUpperCase() ?? "USD",
    amountDue: fromCents(object.amount_due ?? object.amount_paid),
    amountPaid: status === "PAID" ? fromCents(object.amount_paid ?? object.amount_due) : 0,
    hostedUrl: nestedString(object, "hosted_invoice_url"),
    pdfUrl: nestedString(object, "invoice_pdf"),
    paidAt: status === "PAID" ? new Date() : undefined,
    failedAt: status === "FAILED" ? new Date() : undefined,
    failureReason: status === "FAILED" ? nestedString(object, "failure_message") ?? "Payment failed" : undefined
  };
  if (externalInvoiceId) {
    await prisma.billingInvoice.upsert({
      where: { externalInvoiceId },
      update: data,
      create: { externalInvoiceId, ...data }
    });
  } else {
    await prisma.billingInvoice.create({ data });
  }
  if (subscription && status === "FAILED") {
    await prisma.subscription.update({ where: { id: subscription.id }, data: { status: "PAST_DUE" } });
  }
}

export async function validateProductionBillingCatalog() {
  if (!isProduction) return;
  const incompletePlans = await prisma.subscriptionPlan.findMany({
    where: {
      isActive: true,
      OR: [
        { stripeMonthlyPriceId: null },
        { stripeQuarterlyPriceId: null },
        { stripeAnnualPriceId: null }
      ]
    },
    select: { code: true }
  });
  if (incompletePlans.length) {
    throw new Error(`Active subscription plans are missing Stripe Price IDs: ${incompletePlans.map((plan) => plan.code).join(", ")}`);
  }
}

export function parseWebhookPayload(rawBody: Buffer, signature?: string) {
  if (stripe && env.STRIPE_WEBHOOK_SECRET) {
    if (!signature) throw new ApiError(400, "Missing Stripe webhook signature");
    const event = stripe.webhooks.constructEvent(rawBody, signature, env.STRIPE_WEBHOOK_SECRET);
    return webhookEventSchema.parse({
      id: event.id,
      type: event.type,
      data: { object: JSON.parse(JSON.stringify(event.data.object)) }
    });
  }
  if (!env.ALLOW_LOCAL_BILLING) throw new ApiError(503, "Stripe billing is not configured");
  return webhookEventSchema.parse(JSON.parse(rawBody.toString("utf8")));
}

export async function getBillingOverview(organizationId: string) {
  const [subscription, plans, invoices, paymentMethods, events, metrics] = await Promise.all([
    prisma.subscription.findUnique({ where: { organizationId }, include: { plan: true } }),
    prisma.subscriptionPlan.findMany({ where: { isActive: true }, orderBy: { monthlyPrice: "asc" } }),
    prisma.billingInvoice.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 25 }),
    prisma.paymentMethodRecord.findMany({ where: { organizationId }, orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] }),
    prisma.billingEvent.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.billingInvoice.aggregate({ where: { organizationId }, _sum: { amountPaid: true, amountDue: true }, _count: { _all: true } })
  ]);
  const failedPayments = await prisma.billingInvoice.count({ where: { organizationId, status: "FAILED" } });
  return {
    provider: stripe ? "stripe" : env.ALLOW_LOCAL_BILLING ? "local" : "unconfigured",
    subscription,
    plans,
    invoices,
    paymentMethods,
    events,
    metrics: {
      invoiceCount: metrics._count._all,
      amountDue: metrics._sum.amountDue ?? 0,
      revenue: metrics._sum.amountPaid ?? 0,
      failedPayments
    }
  };
}

export async function createCheckoutSession(organizationId: string, input: z.infer<typeof subscriptionChangeSchema>, context: AuditContext) {
  const plan = await prisma.subscriptionPlan.findUnique({ where: { code: input.planCode } });
  if (!plan || !plan.isActive) throw new ApiError(404, "Subscription plan not found");
  const [existingSubscription, owner] = await Promise.all([
    prisma.subscription.findUnique({ where: { organizationId } }),
    prisma.user.findFirst({ where: { organizationId, roleAssignments: { some: { role: { name: "ADMIN" } } } }, orderBy: { createdAt: "asc" } })
  ]);

  if (existingSubscription?.externalSubscriptionId && activeSubscriptionStatuses.includes(existingSubscription.status)) {
    const portal = await createBillingPortalSession(organizationId, context);
    return { provider: "stripe", checkoutUrl: portal.url, portal: true };
  }

  if (!stripe) {
    if (!env.ALLOW_LOCAL_BILLING) throw new ApiError(503, "Stripe billing is not configured");
    const subscription = await changeSubscription(organizationId, input, context);
    return { provider: "local", subscription, checkoutUrl: env.BILLING_SUCCESS_URL, portal: false };
  }

  const selected = planPrice(plan, input.interval);
  if (!selected.stripePriceId) throw new ApiError(503, `${plan.name} ${input.interval} Stripe Price is not configured`);
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    success_url: env.BILLING_SUCCESS_URL,
    cancel_url: env.BILLING_CANCEL_URL,
    client_reference_id: organizationId,
    ...(existingSubscription?.externalCustomerId ? { customer: existingSubscription.externalCustomerId } : { customer_email: owner?.email }),
    allow_promotion_codes: true,
    metadata: { organizationId, planCode: plan.code, interval: input.interval },
    subscription_data: { metadata: { organizationId, planCode: plan.code, interval: input.interval } },
    line_items: [{ price: selected.stripePriceId, quantity: 1 }]
  });
  await recordAuditLog({
    ...context,
    organizationId,
    action: "billing.checkout_created",
    entityType: "SubscriptionPlan",
    entityId: plan.id,
    metadata: { planCode: plan.code, interval: input.interval, sessionId: session.id, stripePriceId: selected.stripePriceId }
  });
  return { provider: "stripe", checkoutUrl: session.url, sessionId: session.id, portal: false };
}

export async function changeSubscription(organizationId: string, input: z.infer<typeof subscriptionChangeSchema>, context: AuditContext) {
  if (!env.ALLOW_LOCAL_BILLING) throw new ApiError(409, "Direct subscription changes are disabled. Use Stripe checkout or the billing portal.");
  const plan = await prisma.subscriptionPlan.findUnique({ where: { code: input.planCode } });
  if (!plan || !plan.isActive) throw new ApiError(404, "Subscription plan not found");
  const now = new Date();
  const end = addInterval(now, input.interval);
  const existing = await prisma.subscription.findUnique({ where: { organizationId } });
  if (existing?.externalSubscriptionId) throw new ApiError(409, "Existing Stripe subscriptions must be changed in the billing portal");
  const subscription = existing
    ? await prisma.subscription.update({
        where: { id: existing.id },
        data: { planId: plan.id, status: "ACTIVE", billingInterval: input.interval, currentPeriodStart: now, currentPeriodEnd: end, trialEndsAt: null },
        include: { plan: true }
      })
    : await prisma.subscription.create({
        data: { organizationId, planId: plan.id, status: "ACTIVE", billingInterval: input.interval, currentPeriodStart: now, currentPeriodEnd: end },
        include: { plan: true }
      });
  const amount = planPrice(plan, input.interval).amount;
  const organization = await getOrganization(organizationId);
  await prisma.billingInvoice.create({
    data: { organizationId, subscriptionId: subscription.id, number: billingNumber("SUB"), status: "PAID", currency: plan.currency || organization.currency, amountDue: amount, amountPaid: amount, paidAt: now }
  });
  await recordAuditLog({
    ...context,
    organizationId,
    action: "billing.subscription_changed",
    entityType: "Subscription",
    entityId: subscription.id,
    metadata: { planCode: plan.code, interval: input.interval, provider: "local" }
  });
  return subscription;
}

export async function cancelSubscription(organizationId: string, context: AuditContext) {
  const subscription = await prisma.subscription.findUnique({ where: { organizationId } });
  if (!subscription) throw new ApiError(404, "Subscription not found");
  if (stripe && subscription.externalSubscriptionId) {
    await stripe.subscriptions.cancel(subscription.externalSubscriptionId);
  } else if (!env.ALLOW_LOCAL_BILLING) {
    throw new ApiError(409, "This subscription must be managed through Stripe");
  }
  const cancelled = await prisma.subscription.update({ where: { id: subscription.id }, data: { status: "CANCELLED" }, include: { plan: true } });
  await recordAuditLog({ ...context, organizationId, action: "billing.subscription_cancelled", entityType: "Subscription", entityId: subscription.id });
  return cancelled;
}

export async function createBillingPortalSession(organizationId: string, context: AuditContext) {
  if (!stripe) throw new ApiError(503, "Stripe billing is not configured");
  const subscription = await prisma.subscription.findUnique({ where: { organizationId } });
  if (!subscription?.externalCustomerId) throw new ApiError(409, "No Stripe customer exists for this organization yet");
  const session = await stripe.billingPortal.sessions.create({
    customer: subscription.externalCustomerId,
    return_url: env.BILLING_SUCCESS_URL,
    ...(env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID ? { configuration: env.STRIPE_BILLING_PORTAL_CONFIGURATION_ID } : {})
  });
  await recordAuditLog({ ...context, organizationId, action: "billing.portal_opened", entityType: "Subscription", entityId: subscription.id });
  return { url: session.url };
}

export async function handleWebhook(event: z.infer<typeof webhookEventSchema>) {
  const object = event.data.object as Record<string, unknown>;
  const organizationId = await resolveOrganizationId(object, event.type);
  const externalEventId = event.id ?? `local-${event.type}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const billingEvent = await prisma.billingEvent.upsert({
    where: { externalEventId },
    update: { organizationId, payload: toJson(event), eventType: event.type },
    create: { organizationId, eventType: event.type, externalEventId, payload: toJson(event) }
  });
  if (!organizationId) return billingEvent;

  if (event.type === "checkout.session.completed") {
    const selected = await findPlanAndInterval(object);
    if (selected) {
      const now = new Date();
      const existing = await prisma.subscription.findUnique({ where: { organizationId } });
      const data = {
        planId: selected.plan.id,
        billingInterval: selected.interval,
        status: "INCOMPLETE" as SubscriptionStatus,
        currentPeriodStart: now,
        currentPeriodEnd: addInterval(now, selected.interval),
        trialEndsAt: null,
        externalCustomerId: nestedId(object, "customer"),
        externalSubscriptionId: externalSubscriptionId(object)
      };
      if (existing) await prisma.subscription.update({ where: { id: existing.id }, data });
      else await prisma.subscription.create({ data: { organizationId, ...data } });
    }
  }

  if (event.type.startsWith("customer.subscription.")) {
    const selected = await findPlanAndInterval(object);
    const subscriptionId = nestedId(object, "id");
    if (selected && subscriptionId) {
      const currentPeriodStart = readPeriod(object, "current_period_start") ?? new Date();
      const currentPeriodEnd = readPeriod(object, "current_period_end") ?? addInterval(currentPeriodStart, selected.interval);
      const existing = await prisma.subscription.findFirst({
        where: { OR: [{ externalSubscriptionId: subscriptionId }, { organizationId }] },
        orderBy: { createdAt: "desc" }
      });
      const data = {
        planId: selected.plan.id,
        billingInterval: selected.interval,
        status: stripeSubscriptionStatus(object.status, event.type),
        externalCustomerId: nestedId(object, "customer"),
        externalSubscriptionId: subscriptionId,
        currentPeriodStart,
        currentPeriodEnd,
        trialEndsAt: typeof object.trial_end === "number" ? new Date(object.trial_end * 1000) : null
      };
      if (existing) await prisma.subscription.update({ where: { id: existing.id }, data });
      else await prisma.subscription.create({ data: { organizationId, ...data } });
    }
  }

  if (["invoice.paid", "invoice.payment_succeeded", "payment.succeeded"].includes(event.type)) {
    await upsertStripeInvoice(organizationId, object, "PAID");
  }
  if (["invoice.payment_failed", "payment.failed"].includes(event.type)) {
    await upsertStripeInvoice(organizationId, object, "FAILED");
  }
  if (event.type === "customer.subscription.trial_will_end") {
    const admins = await prisma.user.findMany({
      where: { organizationId, roleAssignments: { some: { role: { name: "ADMIN" } } }, isActive: true },
      select: { id: true }
    });
    if (admins.length) {
      await prisma.notification.createMany({
        data: admins.map((admin) => ({
          organizationId,
          userId: admin.id,
          title: "Subscription trial ending soon",
          body: "Your IBMS trial will end soon. Add or confirm a payment method in billing.",
          type: "ACTION_REQUIRED" as const,
          actionUrl: "/admin"
        }))
      });
    }
  }
  return billingEvent;
}
