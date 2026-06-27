import { prisma } from "../../config/prisma.js";
import { isProduction } from "../../config/env.js";
import { ApiError } from "../../lib/errors.js";
import { pageResult } from "../../lib/pagination.js";
import { getObjectDownload, putObject } from "../../services/object-storage.service.js";
import { createOpaqueToken, hashOpaqueToken } from "../../services/token.service.js";
import { sendMail } from "../../services/mail.service.js";
import { recordAuditLog, type AuditContext } from "../../services/audit.service.js";
import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { adminUsersQuerySchema } from "./admin.schemas.js";
import type { exportCreateSchema, invitationCreateSchema, organizationSettingsSchema, roleCreateSchema, roleUpdateSchema, userBulkActionSchema, userSuspendSchema, userUpdateSchema } from "./admin.schemas.js";

function toPublicInvitation(invitation: { tokenHash?: string; [key: string]: unknown }) {
  const { tokenHash: _tokenHash, ...publicInvitation } = invitation;
  return publicInvitation;
}

const userSelect = {
  id: true,
  email: true,
  name: true,
  phone: true,
  isActive: true,
  suspendedAt: true,
  suspensionReason: true,
  deletedAt: true,
  emailVerifiedAt: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  roleAssignments: { include: { role: true } }
} satisfies Prisma.UserSelect;

type UserWithRoles = Prisma.UserGetPayload<{ select: typeof userSelect }>;

function userStatus(user: Pick<UserWithRoles, "isActive" | "suspendedAt" | "deletedAt">) {
  if (user.deletedAt) return "DELETED";
  if (user.suspendedAt) return "SUSPENDED";
  return user.isActive ? "ACTIVE" : "INACTIVE";
}

function toPublicUser(user: UserWithRoles) {
  return {
    ...user,
    roles: user.roleAssignments.map((assignment) => assignment.role.name),
    status: userStatus(user),
    roleAssignments: undefined
  };
}

async function getTenantUser(organizationId: string, userId: string) {
  const user = await prisma.user.findFirst({ where: { id: userId, organizationId }, select: userSelect });
  if (!user) throw new ApiError(404, "User not found");
  return user;
}

function userHasAdminRole(user: UserWithRoles) {
  return user.roleAssignments.some((assignment) => assignment.role.name === "ADMIN");
}

async function ensureAnotherActiveAdmin(organizationId: string, targetUserId: string) {
  const anotherAdmin = await prisma.user.findFirst({
    where: {
      organizationId,
      id: { not: targetUserId },
      isActive: true,
      deletedAt: null,
      roleAssignments: { some: { role: { name: "ADMIN" } } }
    },
    select: { id: true }
  });
  if (!anotherAdmin) {
    throw new ApiError(409, "At least one active administrator must remain in the organization");
  }
}

async function revokeUserSessions(organizationId: string, userId: string) {
  await prisma.session.updateMany({
    where: { organizationId, userId, revokedAt: null },
    data: { revokedAt: new Date() }
  });
}

export async function getOverview(organizationId: string) {
  const [organization, users, roles, invitations, auditLogs, sessions, subscription, plans, aiUsage, dataExports, supportTickets] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: organizationId },
      include: {
        _count: {
          select: {
            users: true,
            customers: true,
            products: true,
            invoices: true,
            employees: true
          }
        }
      }
    }),
    prisma.user.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: userSelect
    }),
    prisma.role.findMany({ where: { organizationId }, orderBy: { name: "asc" } }),
    prisma.userInvitation.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.auditLog.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.session.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: { user: { select: { email: true, name: true } } }
    }),
    prisma.subscription.findUnique({ where: { organizationId }, include: { plan: true } }),
    prisma.subscriptionPlan.findMany({ where: { isActive: true }, orderBy: { monthlyPrice: "asc" } }),
    prisma.aiUsage.aggregate({
      where: { organizationId },
      _sum: { totalTokens: true, estimatedCost: true },
      _count: { _all: true }
    }),
    prisma.dataExport.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 20 }),
    prisma.supportTicket.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 50 })
  ]);

  if (!organization) throw new ApiError(404, "Organization not found");

  return {
    organization,
    users: users.map(toPublicUser),
    roles,
    invitations: invitations.map(toPublicInvitation),
    auditLogs,
    sessions,
    subscription,
    plans,
    dataExports,
    supportTickets,
    aiUsage: {
      requests: aiUsage._count._all,
      totalTokens: aiUsage._sum.totalTokens ?? 0,
      estimatedCost: aiUsage._sum.estimatedCost ?? 0
    }
  };
}

export async function listUsers(organizationId: string, input: unknown) {
  const parsed = adminUsersQuerySchema.parse(input);
  const skip = (parsed.page - 1) * parsed.pageSize;
  const where: Prisma.UserWhereInput = { organizationId };
  if (parsed.search) {
    where.OR = [
      { name: { contains: parsed.search } },
      { email: { contains: parsed.search } }
    ];
  }
  if (parsed.role) {
    where.roleAssignments = { some: { role: { name: parsed.role } } };
  }
  if (parsed.status === "active") {
    where.isActive = true;
    where.deletedAt = null;
  }
  if (parsed.status === "suspended") {
    where.suspendedAt = { not: null };
    where.deletedAt = null;
  }
  if (parsed.status === "deleted") {
    where.deletedAt = { not: null };
  }

  const orderBy: Prisma.UserOrderByWithRelationInput[] = parsed.sortBy === "status"
    ? [{ deletedAt: parsed.sortDir }, { suspendedAt: parsed.sortDir }, { isActive: parsed.sortDir }, { createdAt: "desc" }]
    : [{ [parsed.sortBy]: parsed.sortDir } as Prisma.UserOrderByWithRelationInput];

  const [items, total] = await Promise.all([
    prisma.user.findMany({ where, orderBy, skip, take: parsed.pageSize, select: userSelect }),
    prisma.user.count({ where })
  ]);

  return pageResult(items.map(toPublicUser), total, parsed.page, parsed.pageSize);
}

export async function getUserAuditHistory(organizationId: string, userId: string) {
  await getTenantUser(organizationId, userId);
  return prisma.auditLog.findMany({
    where: {
      organizationId,
      OR: [
        { entityType: "User", entityId: userId },
        { actorUserId: userId, action: { startsWith: "user." } },
        { actorUserId: userId, action: { startsWith: "auth." } },
        { actorUserId: userId, action: { startsWith: "security." } }
      ]
    },
    orderBy: { createdAt: "desc" },
    take: 100
  });
}

export async function updateUser(organizationId: string, actorUserId: string, userId: string, input: z.infer<typeof userUpdateSchema>, context: AuditContext) {
  const target = await getTenantUser(organizationId, userId);
  if (target.deletedAt) throw new ApiError(409, "Restore this user before editing them");

  if (input.email && input.email !== target.email) {
    const duplicate = await prisma.user.findFirst({ where: { organizationId, email: input.email, id: { not: userId } }, select: { id: true } });
    if (duplicate) throw new ApiError(409, "A user with this email already exists in this organization");
  }

  const previousRoles = target.roleAssignments.map((assignment) => assignment.role.name);
  let roleIds: string[] | undefined;
  if (input.roleNames) {
    const roles = await prisma.role.findMany({ where: { organizationId, name: { in: input.roleNames } }, select: { id: true, name: true } });
    const foundRoleNames = new Set(roles.map((role) => role.name));
    const missing = input.roleNames.filter((roleName) => !foundRoleNames.has(roleName));
    if (missing.length) throw new ApiError(400, `Unknown roles: ${missing.join(", ")}`);
    if (userId === actorUserId && !input.roleNames.includes("ADMIN")) {
      throw new ApiError(409, "You cannot remove your own administrator access");
    }
    if (userHasAdminRole(target) && !input.roleNames.includes("ADMIN")) {
      await ensureAnotherActiveAdmin(organizationId, userId);
    }
    roleIds = roles.map((role) => role.id);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: userId },
      data: {
        name: input.name,
        email: input.email,
        phone: input.phone === "" ? null : input.phone
      },
      select: userSelect
    });
    if (roleIds) {
      await tx.roleAssignment.deleteMany({ where: { userId } });
      await tx.roleAssignment.createMany({ data: roleIds.map((roleId) => ({ userId, roleId })) });
    }
    return tx.user.findUniqueOrThrow({ where: { id: user.id }, select: userSelect });
  });

  if (roleIds) await revokeUserSessions(organizationId, userId);

  await recordAuditLog({
    ...context,
    organizationId,
    action: "user.updated",
    entityType: "User",
    entityId: userId,
    metadata: {
      previous: { email: target.email, name: target.name, phone: target.phone, roles: previousRoles },
      updated: { email: input.email, name: input.name, phone: input.phone, roles: input.roleNames }
    }
  });

  return toPublicUser(updated);
}

export async function suspendUser(organizationId: string, actorUserId: string, userId: string, input: z.infer<typeof userSuspendSchema>, context: AuditContext) {
  const target = await getTenantUser(organizationId, userId);
  if (userId === actorUserId) throw new ApiError(409, "You cannot suspend your own account");
  if (target.deletedAt) throw new ApiError(409, "Deleted users cannot be suspended");
  if (userHasAdminRole(target)) await ensureAnotherActiveAdmin(organizationId, userId);

  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      isActive: false,
      suspendedAt: new Date(),
      suspensionReason: input.reason,
      refreshTokenHash: null
    },
    select: userSelect
  });
  await revokeUserSessions(organizationId, userId);
  await recordAuditLog({ ...context, organizationId, action: "user.suspended", entityType: "User", entityId: userId, metadata: { reason: input.reason } });
  return toPublicUser(updated);
}

export async function reactivateUser(organizationId: string, _actorUserId: string, userId: string, context: AuditContext) {
  const target = await getTenantUser(organizationId, userId);
  if (target.deletedAt) throw new ApiError(409, "Restore this user before reactivating them");
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { isActive: true, suspendedAt: null, suspensionReason: null },
    select: userSelect
  });
  await recordAuditLog({ ...context, organizationId, action: "user.reactivated", entityType: "User", entityId: userId });
  return toPublicUser(updated);
}

export async function softDeleteUser(organizationId: string, actorUserId: string, userId: string, context: AuditContext) {
  const target = await getTenantUser(organizationId, userId);
  if (userId === actorUserId) throw new ApiError(409, "You cannot delete your own account");
  if (userHasAdminRole(target)) await ensureAnotherActiveAdmin(organizationId, userId);
  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      isActive: false,
      suspendedAt: null,
      suspensionReason: null,
      deletedAt: new Date(),
      refreshTokenHash: null
    },
    select: userSelect
  });
  await revokeUserSessions(organizationId, userId);
  await recordAuditLog({ ...context, organizationId, action: "user.deleted", entityType: "User", entityId: userId });
  return toPublicUser(updated);
}

export async function restoreUser(organizationId: string, _actorUserId: string, userId: string, context: AuditContext) {
  await getTenantUser(organizationId, userId);
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { isActive: true, suspendedAt: null, suspensionReason: null, deletedAt: null },
    select: userSelect
  });
  await recordAuditLog({ ...context, organizationId, action: "user.restored", entityType: "User", entityId: userId });
  return toPublicUser(updated);
}

export async function bulkUserAction(organizationId: string, actorUserId: string, input: z.infer<typeof userBulkActionSchema>, context: AuditContext) {
  if (input.userIds.includes(actorUserId)) throw new ApiError(409, "Bulk actions cannot target your own account");
  if (input.action === "suspend" && (!input.reason || input.reason.length < 5)) {
    throw new ApiError(422, "Suspension reason is required for bulk suspension");
  }
  const users = [];
  for (const userId of input.userIds) {
    if (input.action === "suspend") users.push(await suspendUser(organizationId, actorUserId, userId, { reason: input.reason! }, context));
    if (input.action === "reactivate") users.push(await reactivateUser(organizationId, actorUserId, userId, context));
    if (input.action === "delete") users.push(await softDeleteUser(organizationId, actorUserId, userId, context));
    if (input.action === "restore") users.push(await restoreUser(organizationId, actorUserId, userId, context));
  }
  return { action: input.action, count: users.length, users };
}

export async function updateSupportTicket(organizationId: string, ticketId: string, status: "OPEN" | "IN_PROGRESS" | "RESOLVED" | "CLOSED", context: AuditContext) {
  const ticket = await prisma.supportTicket.findFirst({ where: { id: ticketId, organizationId } });
  if (!ticket) throw new ApiError(404, "Support ticket not found");
  const updated = await prisma.supportTicket.update({
    where: { id: ticket.id },
    data: {
      status,
      resolvedAt: ["RESOLVED", "CLOSED"].includes(status) ? new Date() : null
    }
  });
  await recordAuditLog({
    ...context,
    organizationId,
    action: "support_ticket.status_changed",
    entityType: "SupportTicket",
    entityId: ticket.id,
    metadata: { previousStatus: ticket.status, status }
  });
  return updated;
}

export async function updateOrganization(organizationId: string, input: z.infer<typeof organizationSettingsSchema>, context: AuditContext) {
  const organization = await prisma.organization.update({
    where: { id: organizationId },
    data: input
  });

  await recordAuditLog({
    ...context,
    organizationId,
    action: "organization.update_settings",
    entityType: "Organization",
    entityId: organizationId,
    metadata: input
  });

  return organization;
}

export async function createInvitation(organizationId: string, input: z.infer<typeof invitationCreateSchema>, context: AuditContext) {
  const [activeUsers, pendingInvitations, subscription] = await Promise.all([
    prisma.user.count({ where: { organizationId, isActive: true } }),
    prisma.userInvitation.count({ where: { organizationId, status: "PENDING", expiresAt: { gt: new Date() } } }),
    prisma.subscription.findUnique({ where: { organizationId }, include: { plan: true } })
  ]);
  if (!subscription || !["ACTIVE", "TRIALING"].includes(subscription.status)) {
    throw new ApiError(402, "An active subscription or trial is required to invite users");
  }
  if (activeUsers + pendingInvitations >= subscription.plan.maxUsers) {
    throw new ApiError(409, `Your ${subscription.plan.name} plan allows up to ${subscription.plan.maxUsers} users`);
  }

  const existingUser = await prisma.user.findFirst({ where: { organizationId, email: input.email } });
  if (existingUser) throw new ApiError(409, "A user with this email already exists in this organization");

  const existingPending = await prisma.userInvitation.findFirst({
    where: {
      organizationId,
      email: input.email,
      status: "PENDING",
      expiresAt: { gt: new Date() }
    }
  });
  if (existingPending) throw new ApiError(409, "A pending invitation already exists for this email");

  const token = createOpaqueToken();
  const invitation = await prisma.userInvitation.create({
    data: {
      organizationId,
      email: input.email,
      roleName: input.roleName,
      tokenHash: await hashOpaqueToken(token),
      invitedById: context.actorUserId,
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 7)
    }
  });

  await sendMail({
    to: input.email,
    subject: "You are invited to IBMS",
    html: `<p>You were invited to join IBMS.</p><p>Use this invitation token within 7 days:</p><code>${token}</code>`
  });

  await recordAuditLog({
    ...context,
    organizationId,
    action: "user.invitation_created",
    entityType: "UserInvitation",
    entityId: invitation.id,
    metadata: { email: input.email, roleName: input.roleName }
  });

  return {
    ...toPublicInvitation(invitation),
    invitationToken: isProduction ? undefined : token
  };
}

export async function revokeInvitation(organizationId: string, invitationId: string, context: AuditContext) {
  const invitation = await prisma.userInvitation.findFirst({ where: { id: invitationId, organizationId } });
  if (!invitation) throw new ApiError(404, "Invitation not found");
  if (invitation.status !== "PENDING") throw new ApiError(409, "Only pending invitations can be revoked");

  const updated = await prisma.userInvitation.update({
    where: { id: invitationId },
    data: { status: "REVOKED" }
  });

  await recordAuditLog({
    ...context,
    organizationId,
    action: "user.invitation_revoked",
    entityType: "UserInvitation",
    entityId: invitationId,
    metadata: { email: invitation.email }
  });

  return toPublicInvitation(updated);
}

export async function resendInvitation(organizationId: string, invitationId: string, context: AuditContext) {
  const invitation = await prisma.userInvitation.findFirst({ where: { id: invitationId, organizationId } });
  if (!invitation) throw new ApiError(404, "Invitation not found");
  if (invitation.status !== "PENDING") throw new ApiError(409, "Only pending invitations can be resent");
  const token = createOpaqueToken();
  const updated = await prisma.userInvitation.update({
    where: { id: invitationId },
    data: { tokenHash: await hashOpaqueToken(token), expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 7) }
  });
  await sendMail({ to: invitation.email, subject: "Your IBMS invitation", html: `<p>Your invitation was resent.</p><code>${token}</code>` });
  await recordAuditLog({ ...context, organizationId, action: "user.invitation_resent", entityType: "UserInvitation", entityId: invitationId, metadata: { email: invitation.email } });
  return { ...toPublicInvitation(updated), invitationToken: isProduction ? undefined : token };
}

export async function updateRole(organizationId: string, roleId: string, input: z.infer<typeof roleUpdateSchema>, context: AuditContext) {
  const role = await prisma.role.findFirst({ where: { id: roleId, organizationId } });
  if (!role) throw new ApiError(404, "Role not found");
  if (role.name === "ADMIN" && !input.permissions.includes("*")) {
    throw new ApiError(400, "Admin role must keep wildcard permissions");
  }

  const updated = await prisma.role.update({
    where: { id: roleId },
    data: { permissions: input.permissions }
  });

  await recordAuditLog({
    ...context,
    organizationId,
    action: "role.permissions_updated",
    entityType: "Role",
    entityId: roleId,
    metadata: { roleName: role.name, permissions: input.permissions }
  });

  return updated;
}

export async function createRole(organizationId: string, input: z.infer<typeof roleCreateSchema>, context: AuditContext) {
  const permissions = input.cloneFromRoleId
    ? await prisma.role.findFirst({ where: { id: input.cloneFromRoleId, organizationId } }).then((role) => {
        if (!role) throw new ApiError(404, "Role to clone was not found");
        return role.permissions as string[];
      })
    : input.permissions;

  const role = await prisma.role.create({
    data: {
      organizationId,
      name: input.name,
      permissions
    }
  });

  await recordAuditLog({
    ...context,
    organizationId,
    action: "role.created",
    entityType: "Role",
    entityId: role.id,
    metadata: { name: input.name, clonedFrom: input.cloneFromRoleId }
  });

  return role;
}

export async function deleteRole(organizationId: string, roleId: string, context: AuditContext) {
  const role = await prisma.role.findFirst({ where: { id: roleId, organizationId }, include: { _count: { select: { assignments: true } } } });
  if (!role) throw new ApiError(404, "Role not found");
  if (["ADMIN", "MANAGER", "EMPLOYEE"].includes(role.name)) throw new ApiError(409, "Built-in roles cannot be deleted");
  if (role._count.assignments) throw new ApiError(409, "Role is assigned to users and cannot be deleted");
  await prisma.role.delete({ where: { id: roleId } });
  await recordAuditLog({ ...context, organizationId, action: "role.deleted", entityType: "Role", entityId: roleId, metadata: { name: role.name } });
  return { deleted: true };
}

export async function revokeSession(organizationId: string, sessionId: string, context: AuditContext) {
  const session = await prisma.session.findFirst({ where: { id: sessionId, organizationId } });
  if (!session) throw new ApiError(404, "Session not found");

  const updated = await prisma.session.update({
    where: { id: sessionId },
    data: { revokedAt: new Date() }
  });

  await recordAuditLog({
    ...context,
    organizationId,
    action: "session.revoked",
    entityType: "Session",
    entityId: sessionId,
    metadata: { userId: session.userId }
  });

  return updated;
}

export async function createDataExport(organizationId: string, requestedById: string | undefined, input: z.infer<typeof exportCreateSchema>, context: AuditContext) {
  const exportRecord = await prisma.dataExport.create({
    data: {
      organizationId,
      requestedById,
      status: "RUNNING",
      scope: input.scope ?? "tenant_core"
    }
  });

  const [organization, users, customers, products, invoices, payments, expenses, employees, auditLogs] = await Promise.all([
    prisma.organization.findUnique({ where: { id: organizationId } }),
    prisma.user.findMany({ where: { organizationId }, select: { id: true, email: true, name: true, isActive: true, createdAt: true } }),
    prisma.customer.findMany({ where: { organizationId } }),
    prisma.product.findMany({ where: { organizationId } }),
    prisma.invoice.findMany({ where: { organizationId }, include: { lines: true } }),
    prisma.payment.findMany({ where: { organizationId } }),
    prisma.expense.findMany({ where: { organizationId } }),
    prisma.employee.findMany({ where: { organizationId } }),
    prisma.auditLog.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 500 })
  ]);

  const payload = {
    exportedAt: new Date().toISOString(),
    scope: input.scope ?? "tenant_core",
    organization,
    users,
    customers,
    products,
    invoices,
    payments,
    expenses,
    employees,
    auditLogs
  };
  const storageKey = `${organizationId}/exports/${exportRecord.id}.json`;
  await putObject(storageKey, Buffer.from(JSON.stringify(payload, null, 2), "utf8"), "application/json");

  const completed = await prisma.dataExport.update({
    where: { id: exportRecord.id },
    data: {
      status: "COMPLETED",
      completedAt: new Date(),
      fileUrl: storageKey
    }
  });

  await recordAuditLog({
    ...context,
    organizationId,
    action: "data_export.created",
    entityType: "DataExport",
    entityId: exportRecord.id,
    metadata: { scope: input.scope ?? "tenant_core" }
  });

  return completed;
}

export async function getDataExport(organizationId: string, exportId: string) {
  const exported = await prisma.dataExport.findFirst({ where: { id: exportId, organizationId, status: "COMPLETED", fileUrl: { not: null } } });
  if (!exported) throw new ApiError(404, "Completed export not found");
  return exported;
}

export async function getDataExportDownload(organizationId: string, exportId: string) {
  const exported = await getDataExport(organizationId, exportId);
  return { exported, download: await getObjectDownload(exported.fileUrl!) };
}
