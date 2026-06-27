import bcrypt from "bcryptjs";
import { InsightType, LeadStatus } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { env } from "../config/env.js";

export async function ensureReferenceData() {
  const starter = await prisma.subscriptionPlan.upsert({
    where: { code: "starter" },
    update: {
      name: "Starter",
      description: "For small teams starting with IBMS.",
      currency: "USD",
      monthlyPrice: 25,
      quarterlyPrice: 70,
      annualPrice: 235,
      maxUsers: 5,
      maxAiCredits: 100,
      features: ["core_erp", "basic_ai", "email_support"],
      isActive: true
    },
    create: {
      code: "starter",
      name: "Starter",
      description: "For small teams starting with IBMS.",
      currency: "USD",
      monthlyPrice: 25,
      quarterlyPrice: 70,
      annualPrice: 235,
      maxUsers: 5,
      maxAiCredits: 100,
      features: ["core_erp", "basic_ai", "email_support"]
    }
  });

  await prisma.subscriptionPlan.upsert({
    where: { code: "growth" },
    update: {
      name: "Growth",
      description: "For growing teams that need automation and stronger AI limits.",
      currency: "USD",
      monthlyPrice: 65,
      quarterlyPrice: 180,
      annualPrice: 610,
      maxUsers: 25,
      maxAiCredits: 1000,
      features: ["core_erp", "advanced_ai", "workflow_automation", "priority_support"],
      isActive: true
    },
    create: {
      code: "growth",
      name: "Growth",
      description: "For growing teams that need automation and stronger AI limits.",
      currency: "USD",
      monthlyPrice: 65,
      quarterlyPrice: 180,
      annualPrice: 610,
      maxUsers: 25,
      maxAiCredits: 1000,
      features: ["core_erp", "advanced_ai", "workflow_automation", "priority_support"]
    }
  });

  await prisma.subscriptionPlan.upsert({
    where: { code: "scale" },
    update: {
      name: "Professional",
      description: "For established, multi-location SMEs with advanced controls.",
      currency: "USD",
      monthlyPrice: 149,
      quarterlyPrice: 415,
      annualPrice: 1400,
      maxUsers: 100,
      maxAiCredits: 5000,
      features: ["core_erp", "advanced_ai", "workflow_automation", "data_exports", "premium_support"],
      isActive: true
    },
    create: {
      code: "scale",
      name: "Professional",
      description: "For established, multi-location SMEs with advanced controls.",
      currency: "USD",
      monthlyPrice: 149,
      quarterlyPrice: 415,
      annualPrice: 1400,
      maxUsers: 100,
      maxAiCredits: 5000,
      features: ["core_erp", "advanced_ai", "workflow_automation", "data_exports", "premium_support"]
    }
  });

  await prisma.subscriptionPlan.upsert({
    where: { code: "enterprise" },
    update: {
      name: "Enterprise",
      description: "For larger organizations requiring higher limits and dedicated support.",
      currency: "USD",
      monthlyPrice: 299,
      quarterlyPrice: 835,
      annualPrice: 2810,
      maxUsers: 500,
      maxAiCredits: 20000,
      features: ["core_erp", "advanced_ai", "workflow_automation", "data_exports", "premium_support", "enterprise_controls"],
      isActive: true
    },
    create: {
      code: "enterprise",
      name: "Enterprise",
      description: "For larger organizations requiring higher limits and dedicated support.",
      currency: "USD",
      monthlyPrice: 299,
      quarterlyPrice: 835,
      annualPrice: 2810,
      maxUsers: 500,
      maxAiCredits: 20000,
      features: ["core_erp", "advanced_ai", "workflow_automation", "data_exports", "premium_support", "enterprise_controls"]
    }
  });

  return starter;
}

async function ensureTenantSubscriptions(starterPlanId: string) {
  const organizations = await prisma.organization.findMany({ select: { id: true } });
  for (const organization of organizations) {
    const existing = await prisma.subscription.findUnique({ where: { organizationId: organization.id } });
    if (existing) continue;
    await prisma.subscription.create({
      data: {
        organizationId: organization.id,
        planId: starterPlanId,
        status: "TRIALING",
        billingInterval: "monthly",
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30),
        trialEndsAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 14)
      }
    });
  }
}

async function ensureDefaultRolePermissions() {
  await Promise.all([
    prisma.role.updateMany({ where: { name: "ADMIN" }, data: { permissions: ["*"] } }),
    prisma.role.updateMany({
      where: { name: "MANAGER" },
      data: { permissions: ["dashboard:read", "crm:*", "inventory:*", "sales:*", "accounting:*", "employees:*", "ai:*", "reports:*", "workflows:*", "files:*", "notifications:write"] }
    }),
    prisma.role.updateMany({
      where: { name: "EMPLOYEE" },
      data: { permissions: ["dashboard:read", "crm:read", "inventory:read", "sales:read"] }
    })
  ]);
}

export async function ensureLocalDemoData() {
  if (env.NODE_ENV === "production") return;

  const starterPlan = await ensureReferenceData();
  const existingUsers = await prisma.user.count();
  if (existingUsers > 0) {
    await ensureTenantSubscriptions(starterPlan.id);
    await ensureDefaultRolePermissions();
    console.log("[bootstrap] Demo data already exists.");
    return;
  }

  console.log("[bootstrap] Creating local demo tenant for admin@acme.test.");

  const passwordHash = await bcrypt.hash("Admin123!ChangeMe", 12);

  const organization = await prisma.organization.create({
    data: {
      name: "Acme SME",
      slug: "acme-sme",
      currency: "USD",
      taxRate: 0.1,
      timezone: "Africa/Casablanca",
      locale: "en"
    }
  });

  await prisma.subscription.create({
    data: {
      organizationId: organization.id,
      planId: starterPlan.id,
      status: "TRIALING",
      billingInterval: "monthly",
      currentPeriodStart: new Date(),
      currentPeriodEnd: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30),
      trialEndsAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 14)
    }
  });

  const [adminRole, managerRole, employeeRole] = await Promise.all([
    prisma.role.create({ data: { organizationId: organization.id, name: "ADMIN", permissions: ["*"] } }),
    prisma.role.create({ data: { organizationId: organization.id, name: "MANAGER", permissions: ["dashboard:read", "crm:*", "inventory:*", "sales:*", "accounting:*", "employees:*", "ai:*", "reports:*", "workflows:*", "files:*", "notifications:write"] } }),
    prisma.role.create({ data: { organizationId: organization.id, name: "EMPLOYEE", permissions: ["dashboard:read", "crm:read", "inventory:read", "sales:read"] } })
  ]);

  const admin = await prisma.user.create({
    data: {
      organizationId: organization.id,
      email: "admin@acme.test",
      name: "Amina Idrissi",
      passwordHash,
      emailVerifiedAt: new Date(),
      roleAssignments: { create: [{ roleId: adminRole.id }, { roleId: managerRole.id }] }
    }
  });

  const user = await prisma.user.create({
    data: {
      organizationId: organization.id,
      email: "employee@acme.test",
      name: "Youssef Benali",
      passwordHash,
      emailVerifiedAt: new Date(),
      roleAssignments: { create: [{ roleId: employeeRole.id }] }
    }
  });

  const manager = await prisma.employee.create({
    data: {
      organizationId: organization.id,
      userId: admin.id,
      employeeNumber: "EMP-001",
      firstName: "Amina",
      lastName: "Idrissi",
      email: "admin@acme.test",
      title: "General Manager",
      department: "Operations",
      hireDate: new Date("2023-01-10"),
      salary: 8500
    }
  });

  const employee = await prisma.employee.create({
    data: {
      organizationId: organization.id,
      userId: user.id,
      employeeNumber: "EMP-002",
      firstName: "Youssef",
      lastName: "Benali",
      email: "employee@acme.test",
      title: "Sales Associate",
      department: "Sales",
      managerId: manager.id,
      hireDate: new Date("2024-03-18"),
      salary: 4200
    }
  });

  await prisma.performanceReview.createMany({
    data: [
      { organizationId: organization.id, employeeId: manager.id, reviewerId: admin.id, score: 91, periodStart: new Date("2026-01-01"), periodEnd: new Date("2026-03-31"), notes: "Strong operational delivery." },
      { organizationId: organization.id, employeeId: employee.id, reviewerId: admin.id, score: 84, periodStart: new Date("2026-01-01"), periodEnd: new Date("2026-03-31"), notes: "Good sales momentum." }
    ]
  });

  const supplier = await prisma.supplier.create({
    data: {
      organizationId: organization.id,
      name: "Atlas Wholesale",
      contactName: "Nora El Fassi",
      email: "orders@atlas.example",
      phone: "+212 600 000 001"
    }
  });

  const products = await Promise.all([
    prisma.product.create({ data: { organizationId: organization.id, supplierId: supplier.id, sku: "SKU-100", barcode: "628100000001", name: "Smart POS Terminal", category: "Hardware", unitPrice: 499, costPrice: 330, taxRate: 0.1, stockQuantity: 4, reorderLevel: 5, reorderQuantity: 15 } }),
    prisma.product.create({ data: { organizationId: organization.id, supplierId: supplier.id, sku: "SKU-200", barcode: "628100000002", name: "Receipt Printer", category: "Hardware", unitPrice: 129, costPrice: 82, taxRate: 0.1, stockQuantity: 22, reorderLevel: 8, reorderQuantity: 15 } }),
    prisma.product.create({ data: { organizationId: organization.id, supplierId: supplier.id, sku: "SKU-300", barcode: "628100000003", name: "Cloud Accounting Setup", category: "Services", unitPrice: 799, costPrice: 260, taxRate: 0.1, stockQuantity: 3, reorderLevel: 3, reorderQuantity: 10 } })
  ]);

  await prisma.inventoryMovement.createMany({
    data: products.map((product) => ({
      organizationId: organization.id,
      productId: product.id,
      performedById: admin.id,
      type: "PURCHASE",
      quantity: product.stockQuantity,
      unitCost: product.costPrice,
      reference: "Opening stock",
      reason: "Local demo seed"
    }))
  });

  const customer = await prisma.customer.create({
    data: {
      organizationId: organization.id,
      companyName: "North Star Retail",
      firstName: "Samira",
      lastName: "Khalil",
      email: "samira@northstar.example",
      phone: "+212 600 000 020",
      status: "ACTIVE",
      source: "Referral",
      lifetimeValue: 2495,
      lastContactedAt: new Date()
    }
  });

  await prisma.lead.create({
    data: {
      organizationId: organization.id,
      customerId: customer.id,
      ownerId: admin.id,
      title: "Inventory modernization package",
      value: 5600,
      status: LeadStatus.QUALIFIED,
      probability: 65,
      nextFollowUpAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 2),
      notes: "Interested in barcode scanning and automated reordering."
    }
  });

  const order = await prisma.order.create({
    data: {
      organizationId: organization.id,
      customerId: customer.id,
      createdById: admin.id,
      orderNumber: "SO-1001",
      status: "CONFIRMED",
      subtotal: 1127,
      taxTotal: 112.7,
      total: 1239.7,
      lines: {
        create: [
          { productId: products[0].id, quantity: 2, unitPrice: 499, taxRate: 0.1, lineTotal: 998 },
          { productId: products[1].id, quantity: 1, unitPrice: 129, taxRate: 0.1, lineTotal: 129 }
        ]
      }
    }
  });

  const invoice = await prisma.invoice.create({
    data: {
      organizationId: organization.id,
      customerId: customer.id,
      orderId: order.id,
      invoiceNumber: "INV-1001",
      status: "SENT",
      issueDate: new Date(),
      dueDate: new Date(Date.now() + 1000 * 60 * 60 * 24 * 14),
      subtotal: 1127,
      taxTotal: 112.7,
      total: 1239.7,
      paidTotal: 500,
      lines: {
        create: [
          { productId: products[0].id, description: "Smart POS Terminal", quantity: 2, unitPrice: 499, taxRate: 0.1, lineTotal: 998 },
          { productId: products[1].id, description: "Receipt Printer", quantity: 1, unitPrice: 129, taxRate: 0.1, lineTotal: 129 }
        ]
      }
    }
  });

  const payment = await prisma.payment.create({
    data: {
      organizationId: organization.id,
      customerId: customer.id,
      invoiceId: invoice.id,
      amount: 500,
      status: "COMPLETED",
      method: "BANK_TRANSFER",
      paidAt: new Date(),
      reference: "TRX-DEMO-1001"
    }
  });

  await prisma.financialTransaction.createMany({
    data: [
      { organizationId: organization.id, paymentId: payment.id, type: "REVENUE", amount: 500, occurredAt: new Date(), description: "Partial payment for INV-1001", reference: "TRX-DEMO-1001" },
      { organizationId: organization.id, type: "EXPENSE", amount: 149, taxAmount: 14.9, occurredAt: new Date(), description: "Monthly SaaS subscriptions", reference: "Cloud Tools Inc." }
    ]
  });

  await prisma.expense.create({
    data: {
      organizationId: organization.id,
      createdById: admin.id,
      category: "SOFTWARE",
      vendor: "Cloud Tools Inc.",
      amount: 149,
      taxAmount: 14.9,
      expenseDate: new Date(),
      description: "Monthly SaaS subscriptions"
    }
  });

  await prisma.notification.createMany({
    data: [
      { organizationId: organization.id, userId: admin.id, title: "Low stock risk", body: "Smart POS Terminal is close to its reorder level.", type: "ACTION_REQUIRED", actionUrl: "/inventory" },
      { organizationId: organization.id, userId: admin.id, title: "Invoice follow-up", body: "INV-1001 has a remaining balance of 739.70.", type: "INFO", actionUrl: "/sales" }
    ]
  });

  await prisma.aiInsight.createMany({
    data: [
      { organizationId: organization.id, createdById: admin.id, type: InsightType.RECOMMENDATION, title: "Prioritize inventory replenishment", summary: "Hardware SKUs are trending down while confirmed sales remain strong.", payload: { products: ["SKU-100"], recommendedQuantity: 15 }, confidence: 0.84 },
      { organizationId: organization.id, createdById: admin.id, type: InsightType.SALES_FORECAST, title: "Projected revenue lift", summary: "Pipeline-weighted opportunities suggest a 12-18% revenue increase over the next 30 days.", payload: { low: 0.12, high: 0.18 }, confidence: 0.78 }
    ]
  });

  await prisma.workflowAutomation.create({
    data: {
      organizationId: organization.id,
      name: "Low stock notification",
      trigger: "inventory.low_stock",
      status: "COMPLETED",
      config: { channel: "notification", threshold: 5 },
      lastRunAt: new Date()
    }
  });

  await prisma.report.create({
    data: {
      organizationId: organization.id,
      generatedById: admin.id,
      name: "Seed Executive Summary",
      type: "executive_summary",
      summary: "Revenue, inventory, CRM, and accounting sample records are available for the local tenant.",
      parameters: { period: "current_month" }
    }
  });
}
