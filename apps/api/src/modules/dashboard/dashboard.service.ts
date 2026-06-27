import dayjs from "dayjs";
import { prisma } from "../../config/prisma.js";
import { generateBusinessInsights } from "../ai/ai.service.js";

function number(value: unknown) {
  return Number(value ?? 0);
}

function monthKey(date: Date) {
  return dayjs(date).format("MMM YYYY");
}

export async function getDashboard(organizationId: string, visibility = { finance: true, people: true, ai: true }) {
  const monthStart = dayjs().startOf("month").toDate();
  const lastSixMonths = dayjs().subtract(5, "month").startOf("month").toDate();

  const [
    currentTransactions,
    salesTransactions,
    customers,
    employees,
    products,
    invoices,
    orders,
    leads,
    recentNotifications,
    recentOrders,
    recentProducts,
    recentCustomers,
    recentEmployees,
    recentExpenses,
    recentWorkflows,
    recentRoles,
    recentInvitations,
    recentPayrollRuns,
    recentInvoices,
    recentPayments,
    insights
  ] = await Promise.all([
    prisma.financialTransaction.findMany({
      where: { organizationId, occurredAt: { gte: monthStart } }
    }),
    prisma.financialTransaction.findMany({
      where: { organizationId, occurredAt: { gte: lastSixMonths } },
      orderBy: { occurredAt: "asc" }
    }),
    prisma.customer.count({ where: { organizationId } }),
    visibility.people ? prisma.employee.findMany({ where: { organizationId }, include: { performanceReviews: true } }) : Promise.resolve([]),
    prisma.product.findMany({ where: { organizationId, status: "ACTIVE" }, orderBy: { stockQuantity: "asc" }, take: 8 }),
    prisma.invoice.findMany({ where: { organizationId, status: { in: ["SENT", "OVERDUE"] } } }),
    prisma.order.count({ where: { organizationId, createdAt: { gte: monthStart } } }),
    prisma.lead.findMany({ where: { organizationId, status: { in: ["QUALIFIED", "PROPOSAL"] } } }),
    prisma.notification.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 5 }),
    prisma.order.findMany({
      where: { organizationId },
      include: { customer: true },
      orderBy: { createdAt: "desc" },
      take: 5
    }),
    prisma.product.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 3 }),
    prisma.customer.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 3 }),
    visibility.people ? prisma.employee.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 3 }) : Promise.resolve([]),
    visibility.finance ? prisma.expense.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 3 }) : Promise.resolve([]),
    prisma.workflowAutomation.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 3 }),
    prisma.role.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 3 }),
    prisma.userInvitation.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 3 }),
    visibility.people ? prisma.payrollRun.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 3 }) : Promise.resolve([]),
    prisma.invoice.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 3 }),
    visibility.finance ? prisma.payment.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 3 }) : Promise.resolve([]),
    visibility.ai ? generateBusinessInsights({ organizationId }) : Promise.resolve([])
  ]);

  const revenue = currentTransactions.filter((tx) => tx.type === "REVENUE").reduce((sum, tx) => sum + number(tx.amount), 0);
  const expenses = currentTransactions.filter((tx) => tx.type === "EXPENSE").reduce((sum, tx) => sum + number(tx.amount), 0);
  const unpaidInvoices = invoices.reduce((sum, invoice) => sum + number(invoice.total) - number(invoice.paidTotal), 0);
  const pipelineValue = leads.reduce((sum, lead) => sum + number(lead.value) * (lead.probability / 100), 0);
  const lowStockCount = products.filter((product) => product.stockQuantity <= product.reorderLevel).length;

  const monthBuckets = new Map<string, { month: string; revenue: number; expenses: number }>();
  for (let i = 5; i >= 0; i -= 1) {
    const key = monthKey(dayjs().subtract(i, "month").toDate());
    monthBuckets.set(key, { month: key, revenue: 0, expenses: 0 });
  }

  for (const tx of salesTransactions) {
    const key = monthKey(tx.occurredAt);
    const bucket = monthBuckets.get(key);
    if (!bucket) continue;
    if (tx.type === "REVENUE") bucket.revenue += number(tx.amount);
    if (tx.type === "EXPENSE") bucket.expenses += number(tx.amount);
  }

  const departmentPerformance = new Map<string, { department: string; employees: number; avgScore: number }>();
  for (const employee of employees) {
    const existing = departmentPerformance.get(employee.department) ?? { department: employee.department, employees: 0, avgScore: 0 };
    const latestScore = employee.performanceReviews.at(-1)?.score ?? 80;
    existing.employees += 1;
    existing.avgScore += latestScore;
    departmentPerformance.set(employee.department, existing);
  }

  return {
    visibility,
    kpis: {
      revenue: visibility.finance ? revenue : null,
      expenses: visibility.finance ? expenses : null,
      profit: visibility.finance ? revenue - expenses : null,
      customers,
      activeEmployees: employees.filter((employee) => employee.status === "ACTIVE").length,
      ordersThisMonth: orders,
      unpaidInvoices: visibility.finance ? unpaidInvoices : null,
      pipelineValue,
      lowStockCount
    },
    salesTrend: visibility.finance ? [...monthBuckets.values()] : [],
    inventoryAlerts: products
      .filter((product) => product.stockQuantity <= product.reorderLevel)
      .map((product) => ({
        id: product.id,
        sku: product.sku,
        name: product.name,
        stockQuantity: product.stockQuantity,
        reorderLevel: product.reorderLevel
      })),
    employeePerformance: visibility.people ? [...departmentPerformance.values()].map((item) => ({
      ...item,
      avgScore: Math.round(item.avgScore / item.employees)
    })) : [],
    recentActivities: [
      ...recentOrders.map((order) => ({
        id: order.id,
        type: "order",
        title: `${order.orderNumber} for ${order.customer.companyName ?? `${order.customer.firstName} ${order.customer.lastName}`}`,
        amount: Number(order.total),
        createdAt: order.createdAt
      })),
      ...recentNotifications.map((notification) => ({
        id: notification.id,
        type: "notification",
        title: notification.title,
        body: notification.body,
        createdAt: notification.createdAt
      })),
      ...recentProducts.map((item) => ({ id: item.id, type: "product", title: `Product added: ${item.name}`, createdAt: item.createdAt })),
      ...recentCustomers.map((item) => ({ id: item.id, type: "customer", title: `Customer added: ${item.companyName ?? `${item.firstName} ${item.lastName}`}`, createdAt: item.createdAt })),
      ...recentEmployees.map((item) => ({ id: item.id, type: "employee", title: `Employee added: ${item.firstName} ${item.lastName}`, createdAt: item.createdAt })),
      ...recentExpenses.map((item) => ({ id: item.id, type: "expense", title: `Expense recorded: ${item.description}`, amount: Number(item.amount), createdAt: item.createdAt })),
      ...recentWorkflows.map((item) => ({ id: item.id, type: "workflow", title: `Workflow created: ${item.name}`, createdAt: item.createdAt })),
      ...recentRoles.map((item) => ({ id: item.id, type: "role", title: `Role created: ${item.name}`, createdAt: item.createdAt })),
      ...recentInvitations.map((item) => ({ id: item.id, type: "invitation", title: `Invitation ${item.status.toLowerCase()}: ${item.email}`, createdAt: item.createdAt })),
      ...recentPayrollRuns.map((item) => ({ id: item.id, type: "payroll", title: "Payroll run completed", amount: Number(item.totalNet), createdAt: item.createdAt })),
      ...recentInvoices.map((item) => ({ id: item.id, type: "invoice", title: `Invoice created: ${item.invoiceNumber}`, amount: Number(item.total), createdAt: item.createdAt })),
      ...recentPayments.map((item) => ({ id: item.id, type: "payment", title: "Payment recorded", amount: Number(item.amount), createdAt: item.createdAt }))
    ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 8),
    aiRecommendations: insights.slice(0, 4)
  };
}
