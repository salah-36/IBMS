import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { prisma } from "../config/prisma.js";
import { ApiError } from "../lib/errors.js";

type AccessTokenPayload = {
  sub: string;
  org: string;
  email: string;
  roles: string[];
  sid: string;
};

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.header("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7) : undefined;

  if (!token) throw new ApiError(401, "Missing bearer token");

  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
    if (!payload.sid) throw new ApiError(401, "Invalid or expired token");

    const user = await prisma.user.findFirst({
      where: { id: payload.sub, organizationId: payload.org, isActive: true },
      include: {
        roleAssignments: { include: { role: true } },
        sessions: { where: { id: payload.sid, revokedAt: null, expiresAt: { gt: new Date() } }, select: { id: true } }
      }
    });
    if (!user || !user.sessions.length) throw new ApiError(401, "User is inactive or session has been revoked");
    if (env.REQUIRE_EMAIL_VERIFICATION && !user.emailVerifiedAt) {
      throw new ApiError(403, "Verify your email address before continuing");
    }

    req.user = {
      id: user.id,
      organizationId: user.organizationId,
      email: user.email,
      roles: user.roleAssignments.map((assignment) => assignment.role.name),
      permissions: [...new Set(user.roleAssignments.flatMap((assignment) => assignment.role.permissions as string[]))],
      sessionId: payload.sid
    };
    if (env.REQUIRE_ADMIN_MFA && req.user.roles.includes("ADMIN")) {
      const mfaAllowedPath = ["/api/security", "/api/auth/me", "/api/auth/logout", "/api/preferences"].some((prefix) => req.originalUrl.startsWith(prefix));
      if (!mfaAllowedPath) {
        const [activeFactors, passkeys] = await Promise.all([
          prisma.mfaFactor.count({ where: { organizationId: user.organizationId, userId: user.id, status: "ACTIVE" } }),
          prisma.passkeyCredential.count({ where: { organizationId: user.organizationId, userId: user.id } })
        ]);
        if (!activeFactors && !passkeys) {
          throw new ApiError(428, "Administrator MFA enrollment required");
        }
      }
    }
    next();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(401, "Invalid or expired token");
  }
}

export function grantsPermission(granted: string[], required: string) {
  if (granted.includes("*") || granted.includes(required)) return true;
  const [resource] = required.split(":");
  return Boolean(resource && (granted.includes(`${resource}:*`) || granted.includes(`${resource}:manage`)));
}

export function requirePermission(...permissions: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw new ApiError(401, "Authentication required");
    if (permissions.every((permission) => grantsPermission(req.user!.permissions, permission))) return next();
    throw new ApiError(403, "Insufficient permissions");
  };
}
