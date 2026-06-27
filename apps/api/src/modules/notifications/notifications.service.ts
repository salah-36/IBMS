import type { z } from "zod";
import { prisma } from "../../config/prisma.js";
import { ApiError } from "../../lib/errors.js";
import type { notificationCreateSchema } from "./notifications.schemas.js";

export async function listNotifications(organizationId: string, userId: string) {
  return prisma.notification.findMany({
    where: {
      organizationId,
      OR: [{ userId }, { userId: null }]
    },
    orderBy: { createdAt: "desc" },
    take: 50
  });
}

export async function createNotification(organizationId: string, input: z.infer<typeof notificationCreateSchema>) {
  if (input.userId) {
    const user = await prisma.user.findFirst({ where: { id: input.userId, organizationId } });
    if (!user) throw new ApiError(400, "User does not belong to this organization");
  }

  return prisma.notification.create({ data: { organizationId, ...input } });
}

export async function markRead(organizationId: string, id: string, userId: string) {
  const notification = await prisma.notification.findFirst({
    where: {
      id,
      organizationId,
      OR: [{ userId }, { userId: null }]
    }
  });
  if (!notification) throw new ApiError(404, "Notification not found");
  return prisma.notification.update({ where: { id }, data: { readAt: new Date() } });
}
