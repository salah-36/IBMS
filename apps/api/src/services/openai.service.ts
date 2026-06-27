import { InsightType, Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import { env } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { ApiError } from "../lib/errors.js";
import { logger } from "./logger.service.js";

export type AiInsightDraft = {
  type: InsightType;
  title: string;
  summary: string;
  confidence: number;
  payload: Record<string, unknown>;
};

type OpenAiUsage = {
  input_tokens?: number;
  output_tokens?: number;
  total_tokens?: number;
};

type OpenAiResponse = {
  id?: string;
  output_text?: string;
  usage?: OpenAiUsage;
};

const insightTypes = Object.values(InsightType);

function estimateCost(usage: OpenAiUsage) {
  const input = usage.input_tokens ?? 0;
  const output = usage.output_tokens ?? 0;
  return (input * 0.15 + output * 0.6) / 1_000_000;
}

function coerceInsight(value: unknown): AiInsightDraft | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  const type = typeof item.type === "string" && insightTypes.includes(item.type as InsightType) ? (item.type as InsightType) : null;
  const title = typeof item.title === "string" ? item.title.trim().slice(0, 140) : "";
  const summary = typeof item.summary === "string" ? item.summary.trim().slice(0, 700) : "";
  const confidence = typeof item.confidence === "number" ? Math.min(0.99, Math.max(0.1, item.confidence)) : 0.7;
  if (!type || !title || !summary) return null;
  return {
    type,
    title,
    summary,
    confidence,
    payload: typeof item.payload === "object" && item.payload ? (item.payload as Record<string, unknown>) : {}
  };
}

export async function generateOpenAiInsights(input: {
  organizationId: string;
  userId?: string;
  feature: string;
  businessContext: Record<string, unknown>;
}) {
  if (!env.OPENAI_API_KEY) return [];
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const [policy, monthlyUsage, subscription] = await Promise.all([
    prisma.aiGovernancePolicy.upsert({ where: { organizationId: input.organizationId }, update: {}, create: { organizationId: input.organizationId } }),
    prisma.aiUsage.aggregate({
      where: { organizationId: input.organizationId, createdAt: { gte: monthStart } },
      _sum: { totalTokens: true, estimatedCost: true },
      _count: { _all: true }
    }),
    prisma.subscription.findUnique({ where: { organizationId: input.organizationId }, include: { plan: true } })
  ]);
  if (!subscription || !["ACTIVE", "TRIALING"].includes(subscription.status)) throw new ApiError(402, "An active subscription or trial is required for AI features");
  if (monthlyUsage._count._all >= subscription.plan.maxAiCredits) throw new ApiError(429, "Monthly AI request allowance reached");
  if ((monthlyUsage._sum.totalTokens ?? 0) >= policy.monthlyTokenQuota) throw new ApiError(429, "Monthly AI token quota reached");
  if (Number(monthlyUsage._sum.estimatedCost ?? 0) >= Number(policy.monthlyBudget)) throw new ApiError(429, "Monthly AI budget reached");

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.OPENAI_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: env.OPENAI_MODEL,
      input: [
        {
          role: "developer",
          content: [
            {
              type: "input_text",
              text: "You generate concise SME business insights from tenant-scoped aggregate data only. Do not infer or expose data outside the supplied context."
            }
          ]
        },
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: JSON.stringify(input.businessContext)
            }
          ]
        }
      ],
      text: {
        format: {
          type: "json_schema",
          name: "ibms_business_insights",
          strict: false,
          schema: {
            type: "object",
            additionalProperties: false,
            required: ["insights"],
            properties: {
              insights: {
                type: "array",
                maxItems: 3,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: ["type", "title", "summary", "confidence", "payload"],
                  properties: {
                    type: { type: "string", enum: insightTypes },
                    title: { type: "string" },
                    summary: { type: "string" },
                    confidence: { type: "number" },
                    payload: { type: "object", additionalProperties: true }
                  }
                }
              }
            }
          }
        }
      }
    })
  });

  if (!response.ok) {
    const body = await response.text();
    logger.warn("openai_request_failed", { statusCode: response.status, body: body.slice(0, 500), feature: input.feature });
    return [];
  }

  const payload = (await response.json()) as OpenAiResponse;
  let parsed: { insights?: unknown[] } = { insights: [] };
  try {
    parsed = payload.output_text ? JSON.parse(payload.output_text) as { insights?: unknown[] } : parsed;
  } catch (error) {
    logger.warn("openai_response_parse_failed", { responseId: payload.id, error: error instanceof Error ? error.message : String(error) });
  }
  const insights = (parsed.insights ?? []).map(coerceInsight).filter(Boolean) as AiInsightDraft[];
  const providerUsage = payload.usage ?? {};
  const estimatedCost = estimateCost(providerUsage);
  const promptPreview = JSON.stringify(input.businessContext).slice(0, 900);
  const outputSummary = insights.map((insight) => insight.title).join("; ").slice(0, 500);

  await prisma.aiUsage.create({
    data: {
      organizationId: input.organizationId,
      userId: input.userId,
      model: env.OPENAI_MODEL,
      feature: input.feature,
      promptTokens: providerUsage.input_tokens ?? 0,
      completionTokens: providerUsage.output_tokens ?? 0,
      totalTokens: providerUsage.total_tokens ?? 0,
      estimatedCost,
      responseId: payload.id
    } satisfies Prisma.AiUsageUncheckedCreateInput
  });

  await prisma.aiPromptAudit.create({
    data: {
      organizationId: input.organizationId,
      actorUserId: input.userId,
      feature: input.feature,
      promptHash: createHash("sha256").update(promptPreview).digest("hex"),
      promptPreview,
      model: env.OPENAI_MODEL,
      outputSummary,
      estimatedCost
    }
  });

  return insights;
}
