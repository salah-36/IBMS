import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { logger } from "./logger.service.js";

export type AuditContext = {
  organizationId?: string | null;
  actorUserId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
};

export type AuditEvent = AuditContext & {
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  status?: "SUCCESS" | "FAILURE";
  metadata?: Record<string, unknown>;
};

export async function recordAuditLog(event: AuditEvent) {
  try {
    await prisma.auditLog.create({
      data: {
        organizationId: event.organizationId ?? undefined,
        actorUserId: event.actorUserId ?? undefined,
        action: event.action,
        entityType: event.entityType ?? undefined,
        entityId: event.entityId ?? undefined,
        status: event.status ?? "SUCCESS",
        ipAddress: event.ipAddress ?? undefined,
        userAgent: event.userAgent ?? undefined,
        metadata: {
          requestId: event.requestId,
          ...(event.metadata ?? {})
        } as Prisma.InputJsonValue
      }
    });
  } catch (error) {
    logger.warn("audit_log_write_failed", {
      action: event.action,
      requestId: event.requestId,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}
