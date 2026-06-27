import { Prisma, type JobRecord } from "@prisma/client";
import { createDataExport } from "../modules/admin/admin.service.js";
import { generateBusinessInsights } from "../modules/ai/ai.service.js";
import { createNotification } from "../modules/notifications/notifications.service.js";
import { notificationCreateSchema } from "../modules/notifications/notifications.schemas.js";
import { executiveSummary } from "../modules/reports/reports.service.js";
import { storeInvoicePdf } from "../modules/sales/sales.service.js";
import { deliverQueuedEmail } from "./mail.service.js";

function payloadRecord(job: JobRecord) {
  if (!job.payload || typeof job.payload !== "object" || Array.isArray(job.payload)) {
    throw new Error(`${job.type} job payload must be an object`);
  }
  return job.payload as Record<string, unknown>;
}

function requiredString(payload: Record<string, unknown>, key: string) {
  const value = payload[key];
  if (typeof value !== "string" || !value.trim()) throw new Error(`Job payload is missing ${key}`);
  return value;
}

function requiredOrganizationId(job: JobRecord) {
  if (!job.organizationId) throw new Error(`${job.type} job is missing organizationId`);
  return job.organizationId;
}

function jsonResult(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

export async function processDurableJob(job: JobRecord): Promise<Prisma.InputJsonValue> {
  const payload = payloadRecord(job);
  switch (job.type) {
    case "EMAIL":
      return jsonResult(await deliverQueuedEmail(requiredString(payload, "emailMessageId")));
    case "PDF":
      return jsonResult(await storeInvoicePdf(
        requiredOrganizationId(job),
        requiredString(payload, "uploadedById"),
        requiredString(payload, "invoiceId")
      ));
    case "REPORT":
      return jsonResult(await executiveSummary(requiredOrganizationId(job), requiredString(payload, "generatedById")));
    case "AI":
      return jsonResult(await generateBusinessInsights({
        organizationId: requiredOrganizationId(job),
        createdById: typeof payload.createdById === "string" ? payload.createdById : undefined,
        persist: true
      }));
    case "EXPORT":
      return jsonResult(await createDataExport(
        requiredOrganizationId(job),
        typeof payload.requestedById === "string" ? payload.requestedById : undefined,
        { scope: typeof payload.scope === "string" ? payload.scope : "tenant_core" },
        {
          organizationId: requiredOrganizationId(job),
          actorUserId: typeof payload.requestedById === "string" ? payload.requestedById : undefined
        }
      ));
    case "NOTIFICATION":
      return jsonResult(await createNotification(requiredOrganizationId(job), notificationCreateSchema.parse(payload)));
  }
}
