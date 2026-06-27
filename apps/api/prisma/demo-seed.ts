import { PrismaClient, InsightType, NotificationType, LeadStatus, InvoiceStatus, PaymentMethod, PaymentStatus, TransactionType, ExpenseCategory, AttendanceStatus } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash("Admin123!ChangeMe", 12);

  const organization = await prisma.organization.upsert({
    where: { slug: "acme-sme" },
    update: {},
    create: {
      name: "Acme SME",
      slug: "acme-sme",
      currency: "USD",
      taxRate: 0.1,
      timezone: "Africa/Casablanca",
      locale: "en"
    }
  });

  const [adminRole, managerRole, employeeRole] = await Promise.all(
    [
      {
        name: "ADMIN",
        permissions: ["*"]
      },
      {
        name: "MANAGER",
        permissions: ["dashboard:read", "crm:*", "inventory:*", "sales:*", "accounting:read", "employees:read", "ai:read"]
      },
      {
        name: "EMPLOYEE",
        permissions: ["dashboard:read", "crm:read", "inventory:read", "sales:read"]
      }
    ].map((role) =>
      prisma.role.upsert({
        where: { organizationId_name: { organizationId: organization.id, name: role.name } },
        update: { permissions: role.permissions },
        create: { organizationId: organization.id, name: role.name, permissions: role.permissions }
      })
    )
  );

  const admin = await prisma.user.upsert({
    where: { organizationId_email: { organizationId: organization.id, email: "admin@acme.test" } },
    update: { passwordHash, emailVerifiedAt: new Date() },
    create: {
      organizationId: organization.id,
      email: "admin@acme.test",
      name: "Amina Idrissi",
      passwordHash,
      emailVerifiedAt: new Date(),
      roleAssignments: {
        create: [{ roleId: adminRole.id }]
      }
    }
  });

  await prisma.roleAssignment.upsert({
    where: { userId_roleId: { userId: admin.id, roleId: managerRole.id } },
    update: {},
    create: { userId: admin.id, roleId: managerRole.id }
  });

  const employeeUser = await prisma.user.upsert({
    where: { organizationId_email: { organizationId: organization.id, email: "employee@acme.test" } },
    update: { passwordHash, emailVerifiedAt: new Date() },
    create: {
      organizationId: organization.id,
      email: "employee@acme.test",
      name: "Youssef Benali",
      passwordHash,
      emailVerifiedAt: new Date(),
      roleAssignments: { create: [{ roleId: employeeRole.id }] }
    }
  });

  const manager = await prisma.employee.upsert({
    where: { organizationId_employeeNumber: { organizationId: organization.id, employeeNumber: "EMP-001" } },
    update: {},
    create: {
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

  const employee = await prisma.employee.upsert({
    where: { organizationId_employeeNumber: { organizationId: organization.id, employeeNumber: "EMP-002" } },
    update: {},
    create: {
      organizationId: organization.id,
      userId: employeeUser.id,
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

  const supplier = await prisma.supplier.upsert({
    where: { organizationId_name: { organizationId: organization.id, name: "Atlas Wholesale" } },
    update: {},
    create: {
      organizationId: organization.id,
      name: "Atlas Wholesale",
      contactName: "Nora El Fassi",
      email: "orders@atlas.example",
      phone: "+212 600 000 001",
      address: "Casablanca, Morocco"
    }
  });

  const products = await Promise.all(
    [
      ["SKU-100", "Smart POS Terminal", "Hardware", 499, 330, 9, 5, "628100000001"],
      ["SKU-200", "Receipt Printer", "Hardware", 129, 82, 22, 8, "628100000002"],
      ["SKU-300", "Cloud Accounting Setup", "Services", 799, 260, 4, 3, "628100000003"]
    ].map(([sku, name, category, unitPrice, costPrice, stockQuantity, reorderLevel, barcode]) =>
      prisma.product.upsert({
        where: { organizationId_sku: { organizationId: organization.id, sku: String(sku) } },
        update: { stockQuantity: Number(stockQuantity), reorderLevel: Number(reorderLevel) },
        create: {
          organizationId: organization.id,
          supplierId: supplier.id,
          sku: String(sku),
          barcode: String(barcode),
          name: String(name),
          category: String(category),
          unitPrice: Number(unitPrice),
          costPrice: Number(costPrice),
          taxRate: 0.1,
          stockQuantity: Number(stockQuantity),
          reorderLevel: Number(reorderLevel),
          reorderQuantity: 15
        }
      })
    )
  );

  await Promise.all(
    products.map((product) =>
      prisma.inventoryMovement.create({
        data: {
          organizationId: organization.id,
          productId: product.id,
          performedById: admin.id,
          type: "PURCHASE",
          quantity: product.stockQuantity,
          unitCost: product.costPrice,
          reference: "Opening stock",
          reason: "Seed inventory"
        }
      })
    )
  );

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
      address: "Rabat, Morocco",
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

  await prisma.customerActivity.create({
    data: {
      organizationId: organization.id,
      customerId: customer.id,
      ownerId: admin.id,
      type: "call",
      summary: "Discussed Q3 rollout and support requirements.",
      dueAt: new Date(Date.now() + 1000 * 60 * 60 * 24)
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
          {
            productId: products[0].id,
            quantity: 2,
            unitPrice: 499,
            taxRate: 0.1,
            lineTotal: 998
          },
          {
            productId: products[1].id,
            quantity: 1,
            unitPrice: 129,
            taxRate: 0.1,
            lineTotal: 129
          }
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
      status: InvoiceStatus.SENT,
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
      status: PaymentStatus.COMPLETED,
      method: PaymentMethod.BANK_TRANSFER,
      paidAt: new Date(),
      reference: "TRX-SEED-1001"
    }
  });

  await prisma.financialTransaction.create({
    data: {
      organizationId: organization.id,
      paymentId: payment.id,
      type: TransactionType.REVENUE,
      amount: 500,
      occurredAt: new Date(),
      description: "Partial payment for INV-1001",
      reference: "TRX-SEED-1001"
    }
  });

  const expense = await prisma.expense.create({
    data: {
      organizationId: organization.id,
      createdById: admin.id,
      category: ExpenseCategory.SOFTWARE,
      vendor: "Cloud Tools Inc.",
      amount: 149,
      taxAmount: 14.9,
      expenseDate: new Date(),
      description: "Monthly SaaS subscriptions"
    }
  });

  await prisma.financialTransaction.create({
    data: {
      organizationId: organization.id,
      expenseId: expense.id,
      type: TransactionType.EXPENSE,
      amount: 149,
      taxAmount: 14.9,
      occurredAt: new Date(),
      description: "Monthly SaaS subscriptions"
    }
  });

  await prisma.attendance.upsert({
    where: { employeeId_date: { employeeId: employee.id, date: new Date("2026-05-28") } },
    update: {},
    create: {
      organizationId: organization.id,
      employeeId: employee.id,
      date: new Date("2026-05-28"),
      status: AttendanceStatus.PRESENT,
      checkIn: new Date("2026-05-28T09:02:00Z")
    }
  });

  await prisma.notification.createMany({
    data: [
      {
        organizationId: organization.id,
        userId: admin.id,
        title: "Low stock risk",
        body: "Smart POS Terminal is close to its reorder level.",
        type: NotificationType.ACTION_REQUIRED,
        actionUrl: "/inventory"
      },
      {
        organizationId: organization.id,
        userId: admin.id,
        title: "Invoice follow-up",
        body: "INV-1001 has a remaining balance of 739.70.",
        type: NotificationType.INFO,
        actionUrl: "/sales"
      }
    ]
  });

  await prisma.aiInsight.createMany({
    data: [
      {
        organizationId: organization.id,
        createdById: admin.id,
        type: InsightType.RECOMMENDATION,
        title: "Prioritize inventory replenishment",
        summary: "Hardware SKUs are trending down while confirmed sales remain strong. Reorder POS terminals before the next sales push.",
        payload: { products: ["SKU-100"], recommendedQuantity: 15 },
        confidence: 0.84
      },
      {
        organizationId: organization.id,
        createdById: admin.id,
        type: InsightType.SALES_FORECAST,
        title: "Projected revenue lift",
        summary: "Pipeline-weighted opportunities suggest a 12-18% revenue increase over the next 30 days.",
        payload: { low: 0.12, high: 0.18 },
        confidence: 0.78
      }
    ]
  });

  await prisma.report.create({
    data: {
      organizationId: organization.id,
      generatedById: admin.id,
      name: "Seed Executive Summary",
      type: "executive_summary",
      summary: "Revenue, inventory, CRM, and accounting sample records are available for the demo tenant.",
      parameters: { period: "current_month" }
    }
  });

  console.log("Seed completed. Login with admin@acme.test / Admin123!ChangeMe");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
