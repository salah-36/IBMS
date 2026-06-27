import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { ApiError } from "../../lib/errors.js";
import { recordAuditLog, type AuditContext } from "../../services/audit.service.js";
import { enqueueJobRecord } from "../../services/queue.service.js";
import type { z } from "zod";
import type { jobCreateSchema } from "./jobs.schemas.js";

export async function listJobs(organizationId: string) {
  return prisma.jobRecord.findMany({
    where: { organizationId },
    orderBy: [{ status: "asc" }, { scheduledAt: "asc" }],
    take: 100
  });
}

export async function createJob(organizationId: string, input: z.infer<typeof jobCreateSchema>, context: AuditContext) {
  const job = await prisma.jobRecord.create({
    data: {
      organizationId,
      type: input.type,
      name: input.name,
      payload: input.payload as Prisma.InputJsonValue,
      scheduledAt: input.scheduledAt ?? new Date(),
      maxAttempts: input.maxAttempts
    }
  });

  await recordAuditLog({
    ...context,
    organizationId,
    action: "job.created",
    entityType: "JobRecord",
    entityId: job.id,
    metadata: { type: job.type, name: job.name }
  });

  await enqueueJobRecord(job);
  return job;
}

export async function retryJob(organizationId: string, jobId: string, context: AuditContext) {
  const job = await prisma.jobRecord.findFirst({ where: { id: jobId, organizationId } });
  if (!job) throw new ApiError(404, "Job not found");
  if (!["FAILED", "CANCELLED"].includes(job.status)) throw new ApiError(409, "Only failed or cancelled jobs can be retried");

  const updated = await prisma.jobRecord.update({
    where: { id: job.id },
    data: {
      status: "QUEUED",
      attempts: 0,
      lastError: null,
      scheduledAt: new Date(),
      startedAt: null,
      completedAt: null
    }
  });

  await recordAuditLog({
    ...context,
    organizationId,
    action: "job.retried",
    entityType: "JobRecord",
    entityId: job.id
  });

  await enqueueJobRecord(updated);
  return updated;
}
