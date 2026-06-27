import { InsightType, Prisma } from "@prisma/client";
import dayjs from "dayjs";
import { prisma } from "../../config/prisma.js";
import { ApiError } from "../../lib/errors.js";
import { generateOpenAiInsights } from "../../services/openai.service.js";
import type { z } from "zod";
import type { approvalDecisionSchema, approvalRequestSchema, governancePolicySchema } from "./ai.schemas.js";

const compactNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const compactDecimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export type BusinessInsight = {
  type: InsightType;
  title: string;
  summary: string;
  confidence: number;
  payload: Record<string, unknown>;
};

type AiContext = {
  organizationId: string;
  createdById?: string;
  persist?: boolean;
};

function toNumber(value: Prisma.Decimal | number | null | undefined) {
  return Number(value ?? 0);
}

function projectNextValue(values: number[]) {
  if (values.length === 0) return 0;
  if (values.length === 1) return values[0];
  const recent = values.slice(-3);
  const avg = recent.reduce((sum, value) => sum + value, 0) / recent.length;
  const momentum = values.at(-1)! - values.at(-2)!;
  return Math.max(0, Math.round((avg + momentum * 0.35) * 100) / 100);
}

export async function generateBusinessInsights(context: AiContext): Promise<BusinessInsight[]> {
  const since = dayjs().subtract(6, "month").startOf("month").toDate();
  const [transactions, lowStockProducts, openLeads, unpaidInvoices, expenses] = await Promise.all([
    prisma.financialTransaction.findMany({
      where: { organizationId: context.organizationId, occurredAt: { gte: since } },
      orderBy: { occurredAt: "asc" }
    }),
    prisma.product.findMany({
      where: {
        organizationId: context.organizationId,
        status: "ACTIVE"
      },
      orderBy: { stockQuantity: "asc" },
      take: 25
    }),
    prisma.lead.findMany({
      where: { organizationId: context.organizationId, status: { in: ["QUALIFIED", "PROPOSAL"] } },
      orderBy: { value: "desc" },
      take: 10
    }),
    prisma.invoice.findMany({
      where: { organizationId: context.organizationId, status: { in: ["SENT", "OVERDUE"] } },
      orderBy: { dueDate: "asc" },
      take: 10
    }),
    prisma.expense.findMany({
      where: { organizationId: context.organizationId, expenseDate: { gte: since } },
      orderBy: { expenseDate: "asc" }
    })
  ]);

  const monthKeys = Array.from({ length: 6 }, (_, index) => dayjs().subtract(5 - index, "month").format("YYYY-MM"));
  const monthlyRevenue = new Map(monthKeys.map((key) => [key, 0]));
  for (const tx of transactions) {
    if (tx.type === "REVENUE") {
      const key = dayjs(tx.occurredAt).format("YYYY-MM");
      monthlyRevenue.set(key, (monthlyRevenue.get(key) ?? 0) + toNumber(tx.amount));
    }
  }

  const forecast = projectNextValue([...monthlyRevenue.values()]);
  const pipelineWeighted = openLeads.reduce((sum, lead) => sum + toNumber(lead.value) * (lead.probability / 100), 0);
  const unpaidBalance = unpaidInvoices.reduce((sum, invoice) => sum + toNumber(invoice.total) - toNumber(invoice.paidTotal), 0);
  const avgExpense = expenses.length ? expenses.reduce((sum, expense) => sum + toNumber(expense.amount), 0) / expenses.length : 0;
  const unusualExpenses = expenses.filter((expense) => avgExpense > 0 && toNumber(expense.amount) > avgExpense * 1.6);

  const insights: BusinessInsight[] = [
    {
      type: InsightType.SALES_FORECAST,
      title: "Next-month revenue forecast",
      summary: `Expected recognized revenue is approximately ${compactDecimal.format(forecast)} based on recent revenue momentum.`,
      confidence: 0.76,
      payload: { monthSeries: Object.fromEntries(monthlyRevenue), forecast }
    },
    {
      type: InsightType.RECOMMENDATION,
      title: "Pipeline focus recommendation",
      summary: `Qualified and proposal-stage opportunities carry a weighted value of ${compactNumber.format(Math.round(pipelineWeighted))}. Prioritize the highest-value follow-ups this week.`,
      confidence: 0.81,
      payload: { weightedPipeline: pipelineWeighted, leadCount: openLeads.length }
    },
    {
      type: InsightType.RECOMMENDATION,
      title: "Cash collection priority",
      summary: `Open invoices show an unpaid balance of ${compactNumber.format(Math.round(unpaidBalance))}. Escalate overdue accounts before month close.`,
      confidence: 0.83,
      payload: { unpaidBalance, invoiceCount: unpaidInvoices.length }
    }
  ];

  const reorderCandidates = lowStockProducts.filter((product) => product.stockQuantity <= product.reorderLevel).slice(0, 5);

  if (reorderCandidates.length) {
    insights.push({
      type: InsightType.INVENTORY_DEMAND,
      title: "Reorder candidates detected",
      summary: `${reorderCandidates.length} active products are at or below reorder level. Replenish critical SKUs before confirming new orders.`,
      confidence: 0.88,
      payload: {
        products: reorderCandidates.map((product) => ({
          id: product.id,
          sku: product.sku,
          name: product.name,
          stockQuantity: product.stockQuantity,
          reorderLevel: product.reorderLevel,
          reorderQuantity: product.reorderQuantity
        }))
      }
    });
  }

  if (unusualExpenses.length) {
    insights.push({
      type: InsightType.ANOMALY,
      title: "Expense anomaly detected",
      summary: `${unusualExpenses.length} expenses are materially above the six-month average. Review vendor and approval context.`,
      confidence: 0.72,
      payload: {
        averageExpense: avgExpense,
        expenses: unusualExpenses.map((expense) => ({
          id: expense.id,
          vendor: expense.vendor,
          amount: Number(expense.amount),
          category: expense.category
        }))
      }
    });
  }

  if (context.persist) {
    const aiGeneratedInsights = await generateOpenAiInsights({
      organizationId: context.organizationId,
      userId: context.createdById,
      feature: "business_insights",
      businessContext: {
        monthlyRevenue: Object.fromEntries(monthlyRevenue),
        forecast,
        weightedPipeline: pipelineWeighted,
        openLeadCount: openLeads.length,
        unpaidBalance,
        unpaidInvoiceCount: unpaidInvoices.length,
        lowStockProducts: reorderCandidates.map((product) => ({
          sku: product.sku,
          name: product.name,
          stockQuantity: product.stockQuantity,
          reorderLevel: product.reorderLevel
        })),
        unusualExpenseCount: unusualExpenses.length
      }
    });

    insights.push(...aiGeneratedInsights);
  }

  if (context.persist) {
    await prisma.aiInsight.createMany({
      data: insights.map((insight) => ({
        organizationId: context.organizationId,
        createdById: context.createdById,
        type: insight.type,
        title: insight.title,
        summary: insight.summary,
        confidence: insight.confidence,
        payload: insight.payload as Prisma.InputJsonValue
      }))
    });
  }

  return insights;
}

export async function listInsightHistory(organizationId: string) {
  return prisma.aiInsight.findMany({
    where: { organizationId },
    orderBy: { createdAt: "desc" },
    take: 50
  });
}

export async function getGovernanceOverview(organizationId: string) {
  const monthStart = dayjs().startOf("month").toDate();
  const [policy, usage, promptAudits, approvals] = await Promise.all([
    prisma.aiGovernancePolicy.upsert({
      where: { organizationId },
      update: {},
      create: { organizationId }
    }),
    prisma.aiUsage.aggregate({
      where: { organizationId, createdAt: { gte: monthStart } },
      _sum: { totalTokens: true },
      _count: { _all: true }
    }),
    prisma.aiPromptAudit.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
      take: 25,
      include: { actor: { select: { id: true, name: true, email: true } } }
    }),
    prisma.approvalRequest.findMany({
      where: { organizationId },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 25,
      include: { requestedBy: { select: { id: true, name: true, email: true } } }
    })
  ]);

  const estimatedCost = promptAudits
    .filter((audit) => audit.createdAt >= monthStart)
    .reduce((sum, audit) => sum + Number(audit.estimatedCost), 0);

  return {
    policy,
    monthUsage: {
      requestCount: usage._count._all,
      totalTokens: usage._sum.totalTokens ?? 0,
      estimatedCost
    },
    promptAudits,
    approvals
  };
}

export async function updateGovernancePolicy(organizationId: string, input: z.infer<typeof governancePolicySchema>) {
  return prisma.aiGovernancePolicy.upsert({
    where: { organizationId },
    update: input,
    create: {
      organizationId,
      ...input
    }
  });
}

export async function createApprovalRequest(organizationId: string, requestedById: string, input: z.infer<typeof approvalRequestSchema>) {
  return prisma.approvalRequest.create({
    data: {
      organizationId,
      requestedById,
      action: input.action,
      riskLevel: input.riskLevel,
      payload: input.payload as Prisma.InputJsonValue
    },
    include: { requestedBy: { select: { id: true, name: true, email: true } } }
  });
}

export async function decideApprovalRequest(organizationId: string, approvalId: string, decidedById: string, input: z.infer<typeof approvalDecisionSchema>) {
  const request = await prisma.approvalRequest.findFirst({ where: { id: approvalId, organizationId } });
  if (!request) throw new ApiError(404, "Approval request not found");

  return prisma.approvalRequest.update({
    where: { id: request.id },
    data: {
      status: input.status,
      decidedById,
      decidedAt: new Date()
    },
    include: { requestedBy: { select: { id: true, name: true, email: true } } }
  });
}
