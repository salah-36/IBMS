import type { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { getFinancialSummary } from "../accounting/accounting.service.js";
import { generateBusinessInsights } from "../ai/ai.service.js";
import { getDashboard } from "../dashboard/dashboard.service.js";
import type { reportCreateSchema } from "./reports.schemas.js";

export async function listReports(organizationId: string) {
  return prisma.report.findMany({
    where: { organizationId },
    orderBy: { createdAt: "desc" },
    take: 50
  });
}

export async function createReport(organizationId: string, generatedById: string, input: z.infer<typeof reportCreateSchema>) {
  return prisma.report.create({
    data: {
      organizationId,
      generatedById,
      ...input,
      parameters: input.parameters as Prisma.InputJsonValue | undefined
    }
  });
}

export async function executiveSummary(organizationId: string, generatedById: string) {
  const [dashboard, financials, insights] = await Promise.all([
    getDashboard(organizationId),
    getFinancialSummary(organizationId, {}),
    generateBusinessInsights({ organizationId })
  ]);

  const summary = `Revenue ${(dashboard.kpis.revenue ?? 0).toFixed(2)}, profit ${(dashboard.kpis.profit ?? 0).toFixed(2)}, ${dashboard.kpis.lowStockCount} low-stock alerts, ${insights.length} AI insights.`;

  const report = await prisma.report.create({
    data: {
      organizationId,
      generatedById,
      name: "Executive Summary",
      type: "executive_summary",
      summary,
      parameters: { generatedAt: new Date().toISOString() }
    }
  });

  return { report, dashboard, financials, insights };
}
