import type { z } from "zod";
import { prisma } from "../../config/prisma.js";
import { ApiError } from "../../lib/errors.js";
import { recordAuditLog, type AuditContext } from "../../services/audit.service.js";
import type { preferencesUpdateSchema } from "./preferences.schemas.js";

function toPreferences(user: {
  preferredLanguage: string;
  preferredCurrency: string;
  preferredTimezone: string;
  preferredDateFormat: string;
}) {
  return {
    language: user.preferredLanguage,
    currency: user.preferredCurrency,
    timezone: user.preferredTimezone,
    dateFormat: user.preferredDateFormat
  };
}

export async function getPreferences(organizationId: string, userId: string) {
  const user = await prisma.user.findFirst({
    where: { id: userId, organizationId, isActive: true },
    select: {
      preferredLanguage: true,
      preferredCurrency: true,
      preferredTimezone: true,
      preferredDateFormat: true
    }
  });
  if (!user) throw new ApiError(404, "User not found");
  return toPreferences(user);
}

export async function updatePreferences(
  organizationId: string,
  userId: string,
  input: z.infer<typeof preferencesUpdateSchema>,
  context: AuditContext = {}
) {
  const existing = await prisma.user.findFirst({ where: { id: userId, organizationId, isActive: true }, select: { id: true } });
  if (!existing) throw new ApiError(404, "User not found");

  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      preferredLanguage: input.language,
      preferredCurrency: input.currency,
      preferredTimezone: input.timezone,
      preferredDateFormat: input.dateFormat
    },
    select: {
      preferredLanguage: true,
      preferredCurrency: true,
      preferredTimezone: true,
      preferredDateFormat: true
    }
  });

  await recordAuditLog({
    ...context,
    organizationId,
    actorUserId: userId,
    action: "user.preferences_updated",
    entityType: "User",
    entityId: userId,
    metadata: input
  });

  return toPreferences(user);
}
