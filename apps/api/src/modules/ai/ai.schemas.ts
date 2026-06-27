import { z } from "zod";

export const governancePolicySchema = z.object({
  monthlyBudget: z.coerce.number().min(0).max(100000).optional(),
  monthlyTokenQuota: z.coerce.number().int().min(0).max(100000000).optional(),
  requireApprovalForBulk: z.coerce.boolean().optional(),
  requireApprovalForHighImpact: z.coerce.boolean().optional(),
  alertEmail: z.string().trim().email().optional().nullable()
});

export const approvalRequestSchema = z.object({
  action: z.string().trim().min(3).max(120),
  riskLevel: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("MEDIUM"),
  payload: z.record(z.unknown()).default({})
});

export const approvalDecisionSchema = z.object({
  status: z.enum(["APPROVED", "REJECTED"])
});
