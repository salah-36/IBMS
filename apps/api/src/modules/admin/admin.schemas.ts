import { z } from "zod";
import { optionalTrimmedString } from "../../lib/validation.js";

export const idParamsSchema = z.object({ id: z.string().min(1) });

export const organizationSettingsSchema = z.object({
  name: z.string().trim().min(2).optional(),
  currency: z.string().trim().min(3).max(3).optional(),
  taxRate: z.coerce.number().min(0).max(1).optional(),
  timezone: z.string().trim().min(2).optional(),
  locale: z.string().trim().min(2).optional()
});

export const invitationCreateSchema = z.object({
  email: z.string().email().toLowerCase(),
  roleName: z.string().trim().min(2).max(64).regex(/^[A-Z][A-Z0-9_ -]*$/).default("EMPLOYEE")
});

const permissionSchema = z.string().trim().min(1).refine((permission) => {
  if (permission === "*") return true;
  return /^(admin|dashboard|users|crm|customers|projects|inventory|billing|sales|accounting|employees|reports|settings|audit|ai|workflows|files|notifications|onboarding|jobs|monitoring):(read|write|export|manage|payroll|\*)$/.test(permission);
}, "Invalid permission format");

export const roleUpdateSchema = z.object({
  permissions: z.array(permissionSchema).min(1)
});

export const roleCreateSchema = z.object({
  name: z.string().trim().min(2).max(64).regex(/^[A-Z][A-Z0-9_ -]*$/),
  permissions: z.array(permissionSchema).min(1),
  cloneFromRoleId: z.string().min(1).optional()
});

export const exportCreateSchema = z.object({
  scope: optionalTrimmedString.default("tenant_core")
});

export const supportTicketUpdateSchema = z.object({
  status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"])
});

export const adminUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: optionalTrimmedString,
  role: optionalTrimmedString,
  status: z.enum(["all", "active", "suspended", "deleted"]).default("all"),
  sortBy: z.enum(["name", "email", "createdAt", "lastLoginAt", "status"]).default("createdAt"),
  sortDir: z.enum(["asc", "desc"]).default("desc")
});

export const userUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  email: z.string().email().toLowerCase().optional(),
  phone: optionalTrimmedString,
  roleNames: z.array(z.string().trim().min(2).max(64)).min(1).optional()
});

export const userSuspendSchema = z.object({
  reason: z.string().trim().min(5).max(500)
});

export const userBulkActionSchema = z.object({
  userIds: z.array(z.string().min(1)).min(1).max(100),
  action: z.enum(["suspend", "reactivate", "delete", "restore"]),
  reason: optionalTrimmedString
});
