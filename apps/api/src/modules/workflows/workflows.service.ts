import type { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { ApiError } from "../../lib/errors.js";
import type { workflowCreateSchema, workflowUpdateSchema } from "./workflows.schemas.js";

export async function listWorkflows(organizationId: string) {
  return prisma.workflowAutomation.findMany({
    where: { organizationId },
    orderBy: { updatedAt: "desc" }
  });
}

export async function createWorkflow(organizationId: string, input: z.infer<typeof workflowCreateSchema>) {
  return prisma.workflowAutomation.create({
    data: { organizationId, ...input, config: input.config as Prisma.InputJsonValue }
  });
}

export async function updateWorkflow(organizationId: string, id: string, input: z.infer<typeof workflowUpdateSchema>) {
  const workflow = await prisma.workflowAutomation.findFirst({ where: { id, organizationId } });
  if (!workflow) throw new ApiError(404, "Workflow not found");
  const data = {
    ...input,
    config: input.config as Prisma.InputJsonValue | undefined
  };
  return prisma.workflowAutomation.update({
    where: { id },
    data
  });
}

export async function runWorkflow(organizationId: string, id: string) {
  const workflow = await prisma.workflowAutomation.findFirst({ where: { id, organizationId } });
  if (!workflow) throw new ApiError(404, "Workflow not found");
  return prisma.workflowAutomation.update({
    where: { id },
    data: { status: "COMPLETED", lastRunAt: new Date() }
  });
}

export async function deleteWorkflow(organizationId: string, id: string) {
  const workflow = await prisma.workflowAutomation.findFirst({ where: { id, organizationId } });
  if (!workflow) throw new ApiError(404, "Workflow not found");
  await prisma.workflowAutomation.delete({ where: { id } });
  return { deleted: true };
}
