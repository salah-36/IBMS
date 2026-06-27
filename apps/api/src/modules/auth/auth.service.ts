import bcrypt from "bcryptjs";
import { prisma } from "../../config/prisma.js";
import { env, isProduction } from "../../config/env.js";
import { ApiError } from "../../lib/errors.js";
import { compareOpaqueToken, createOpaqueToken, getTokenExpiration, hashOpaqueToken, signAccessToken, signRefreshToken, verifyRefreshToken, type TokenUser } from "../../services/token.service.js";
import { sendMail } from "../../services/mail.service.js";
import { recordAuditLog, type AuditContext } from "../../services/audit.service.js";
import { verifyPasskeyAuthentication, verifySecondFactor } from "../security/security.service.js";
import { CURRENT_LEGAL_VERSION } from "../../services/legal.service.js";
import type { z } from "zod";
import type { acceptInvitationSchema, forgotPasswordSchema, loginSchema, refreshSchema, registerSchema, resendVerificationSchema, resetPasswordSchema, verifyEmailSchema } from "./auth.schemas.js";
import type { passkeyAuthenticationVerifySchema } from "../security/security.schemas.js";

type AuthContext = AuditContext;

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "")
    .slice(0, 48);
}

function extractRoles(user: { roleAssignments: { role: { name: string } }[] }) {
  return user.roleAssignments.map((assignment) => assignment.role.name);
}

function extractPermissions(user: { roleAssignments: { role: { permissions: unknown } }[] }) {
  return [...new Set(user.roleAssignments.flatMap((assignment) => assignment.role.permissions as string[]))];
}

function extractPreferences(user: {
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

function deviceNameFromUserAgent(userAgent?: string | null) {
  if (!userAgent) return undefined;
  if (/edg/i.test(userAgent)) return "Microsoft Edge";
  if (/chrome/i.test(userAgent)) return "Chrome";
  if (/firefox/i.test(userAgent)) return "Firefox";
  if (/safari/i.test(userAgent)) return "Safari";
  return "Unknown browser";
}

async function issueSession(user: TokenUser, context: AuthContext = {}, existingSessionId?: string) {
  const sessionId = existingSessionId ?? createOpaqueToken();
  const accessToken = signAccessToken(user, sessionId);
  const refreshToken = signRefreshToken(user, sessionId);
  const refreshTokenHash = await hashOpaqueToken(refreshToken);
  const expiresAt = getTokenExpiration(refreshToken);

  if (existingSessionId) {
    await prisma.session.update({
      where: { id: existingSessionId },
      data: {
        refreshTokenHash,
        expiresAt,
        lastUsedAt: new Date(),
        revokedAt: null,
        ipAddress: context.ipAddress ?? undefined,
        userAgent: context.userAgent ?? undefined,
        deviceName: deviceNameFromUserAgent(context.userAgent)
      }
    });
  } else {
    await prisma.session.create({
      data: {
        id: sessionId,
        organizationId: user.organizationId,
        userId: user.id,
        refreshTokenHash,
        expiresAt,
        ipAddress: context.ipAddress ?? undefined,
        userAgent: context.userAgent ?? undefined,
        deviceName: deviceNameFromUserAgent(context.userAgent)
      }
    });
  }

  await prisma.user.update({ where: { id: user.id }, data: { refreshTokenHash, lastLoginAt: new Date() } });
  return { accessToken, refreshToken };
}

export async function register(input: z.infer<typeof registerSchema>, context: AuthContext = {}) {
  const organizationSlugBase = slugify(input.organizationName);
  const organizationSlug = organizationSlugBase || `org-${Date.now()}`;
  const passwordHash = await bcrypt.hash(input.password, 12);
  const verificationToken = createOpaqueToken();

  const result = await prisma.$transaction(async (tx) => {
    const starterPlan = await tx.subscriptionPlan.findUnique({ where: { code: "starter" } });
    if (!starterPlan) throw new ApiError(503, "Subscription plans are not configured");
    const organization = await tx.organization.create({
      data: {
        name: input.organizationName,
        slug: organizationSlug
      }
    });

    const roles = await Promise.all(
      [
        { name: "ADMIN", permissions: ["*"] },
        { name: "MANAGER", permissions: ["dashboard:read", "crm:*", "inventory:*", "sales:*", "accounting:*", "employees:*", "ai:*", "reports:*", "workflows:*", "files:*", "notifications:write"] },
        { name: "EMPLOYEE", permissions: ["dashboard:read", "crm:read", "inventory:read", "sales:read"] }
      ].map((role) =>
        tx.role.create({
          data: {
            organizationId: organization.id,
            name: role.name,
            permissions: role.permissions
          }
        })
      )
    );

    const adminRole = roles.find((role) => role.name === "ADMIN");
    if (!adminRole) {
      throw new ApiError(500, "Default role creation failed");
    }

    const user = await tx.user.create({
      data: {
        organizationId: organization.id,
        email: input.email,
        name: input.name,
        passwordHash,
        emailVerificationTokenHash: await hashOpaqueToken(verificationToken),
        roleAssignments: {
          create: [{ roleId: adminRole.id }]
        }
      },
      include: { roleAssignments: { include: { role: true } }, organization: true }
    });

    await tx.legalAcceptance.createMany({
      data: [
        { organizationId: organization.id, userId: user.id, documentKey: "terms", documentVersion: CURRENT_LEGAL_VERSION, ipAddress: context.ipAddress, userAgent: context.userAgent },
        { organizationId: organization.id, userId: user.id, documentKey: "privacy", documentVersion: CURRENT_LEGAL_VERSION, ipAddress: context.ipAddress, userAgent: context.userAgent }
      ]
    });

    await tx.subscription.create({
      data: {
        organizationId: organization.id,
        planId: starterPlan.id,
        status: "TRIALING",
        billingInterval: "monthly",
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30),
        trialEndsAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 14)
      }
    });

    await tx.notification.create({
      data: {
        organizationId: organization.id,
        userId: user.id,
        title: "Welcome to IBMS",
        body: "Your workspace is ready. Start by adding products, customers, and employees.",
        type: "INFO",
        actionUrl: "/dashboard"
      }
    });

    return { organization, user };
  });

  await sendMail({
    to: input.email,
    subject: "Verify your IBMS account",
    html: `<p>Welcome to IBMS.</p><p><a href="${env.APP_ORIGIN.split(",")[0]?.trim()}/login?verifyToken=${encodeURIComponent(verificationToken)}">Verify your email address</a></p>`
  });

  const tokenUser = {
    id: result.user.id,
    organizationId: result.organization.id,
    email: result.user.email,
    roles: extractRoles(result.user)
  };

  const tokens = env.REQUIRE_EMAIL_VERIFICATION
    ? undefined
    : await issueSession(tokenUser, {
        ...context,
        organizationId: result.organization.id,
        actorUserId: result.user.id
      });
  await recordAuditLog({
    ...context,
    organizationId: result.organization.id,
    actorUserId: result.user.id,
    action: "auth.register",
    entityType: "User",
    entityId: result.user.id,
    metadata: { email: result.user.email, organizationSlug: result.organization.slug }
  });
  return {
    user: {
      id: result.user.id,
      name: result.user.name,
      email: result.user.email,
      organization: result.organization,
      roles: tokenUser.roles,
      permissions: extractPermissions(result.user),
      preferences: extractPreferences(result.user)
    },
    tokens,
    requiresEmailVerification: env.REQUIRE_EMAIL_VERIFICATION,
    verificationToken: isProduction ? undefined : verificationToken
  };
}

export async function login(input: z.infer<typeof loginSchema>, context: AuthContext = {}) {
  const user = await prisma.user.findFirst({
    where: {
      email: input.email,
      organization: input.organizationSlug ? { slug: input.organizationSlug } : undefined,
      isActive: true
    },
    include: { roleAssignments: { include: { role: true } }, organization: true }
  });

  if (!user) {
    await recordAuditLog({
      ...context,
      action: "auth.login",
      status: "FAILURE",
      metadata: { email: input.email, organizationSlug: input.organizationSlug, reason: "unknown_user" }
    });
    throw new ApiError(401, "Invalid email or password");
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await recordAuditLog({
      ...context,
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: "auth.login",
      status: "FAILURE",
      metadata: { email: input.email, reason: "account_locked", lockedUntil: user.lockedUntil.toISOString() }
    });
    throw new ApiError(423, "Account temporarily locked because of repeated failed login attempts. Try again later.");
  }

  if (!(await bcrypt.compare(input.password, user.passwordHash))) {
    const failedLoginCount = user.failedLoginCount + 1;
    const lockedUntil = failedLoginCount >= env.AUTH_LOCKOUT_THRESHOLD ? new Date(Date.now() + env.AUTH_LOCKOUT_MINUTES * 60 * 1000) : null;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount,
        lastFailedLoginAt: new Date(),
        lockedUntil
      }
    });
    await recordAuditLog({
      ...context,
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: "auth.login",
      status: "FAILURE",
      metadata: { email: input.email, failedLoginCount, lockedUntil: lockedUntil?.toISOString(), reason: "bad_password" }
    });
    throw new ApiError(401, "Invalid email or password");
  }

  if (env.REQUIRE_EMAIL_VERIFICATION && !user.emailVerifiedAt) {
    await recordAuditLog({
      ...context,
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: "auth.login",
      status: "FAILURE",
      metadata: { email: input.email, reason: "email_unverified" }
    });
    throw new ApiError(403, "Verify your email address before signing in");
  }

  await verifySecondFactor(user.organizationId, user.id, input.mfaCode, input.recoveryCode);

  const tokenUser = {
    id: user.id,
    organizationId: user.organizationId,
    email: user.email,
    roles: extractRoles(user)
  };
  const knownDeviceSession = context.userAgent
    ? await prisma.session.findFirst({
        where: {
          userId: user.id,
          userAgent: context.userAgent
        }
      })
    : null;
  const newDevice = Boolean(context.userAgent && !knownDeviceSession);
  await prisma.user.update({
    where: { id: user.id },
    data: {
      failedLoginCount: 0,
      lockedUntil: null,
      lastFailedLoginAt: null
    }
  });
  const tokens = await issueSession(tokenUser, {
    ...context,
    organizationId: user.organizationId,
    actorUserId: user.id
  });
  await recordAuditLog({
    ...context,
    organizationId: user.organizationId,
    actorUserId: user.id,
    action: "auth.login",
    entityType: "User",
    entityId: user.id,
    metadata: { email: user.email, newDevice, ipAddress: context.ipAddress }
  });
  if (newDevice) {
    await prisma.notification.create({
      data: {
        organizationId: user.organizationId,
        userId: user.id,
        title: "New sign-in detected",
        body: "A login from a new browser or device was detected. Review active sessions if this was not you.",
        type: "WARNING",
        actionUrl: "/admin"
      }
    });
  }

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerifiedAt: user.emailVerifiedAt,
      organization: user.organization,
      roles: tokenUser.roles,
      permissions: extractPermissions(user),
      preferences: extractPreferences(user)
    },
    tokens
  };
}

export async function loginWithPasskey(input: z.infer<typeof passkeyAuthenticationVerifySchema>, context: AuthContext = {}) {
  const verified = await verifyPasskeyAuthentication(input);
  const user = await prisma.user.findFirst({
    where: { id: verified.userId, organizationId: verified.organizationId, isActive: true },
    include: { roleAssignments: { include: { role: true } }, organization: true }
  });
  if (!user) throw new ApiError(401, "Passkey login could not be verified");
  if (user.lockedUntil && user.lockedUntil > new Date()) throw new ApiError(423, "Account temporarily locked because of repeated failed login attempts. Try again later.");
  if (env.REQUIRE_EMAIL_VERIFICATION && !user.emailVerifiedAt) throw new ApiError(403, "Verify your email address before signing in");
  const tokenUser = {
    id: user.id,
    organizationId: user.organizationId,
    email: user.email,
    roles: extractRoles(user)
  };
  const tokens = await issueSession(tokenUser, { ...context, organizationId: user.organizationId, actorUserId: user.id });
  await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginCount: 0, lockedUntil: null, lastFailedLoginAt: null, lastLoginAt: new Date() }
  });
  await recordAuditLog({
    ...context,
    organizationId: user.organizationId,
    actorUserId: user.id,
    action: "auth.passkey_login",
    entityType: "User",
    entityId: user.id
  });
  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerifiedAt: user.emailVerifiedAt,
      organization: user.organization,
      roles: tokenUser.roles,
      permissions: extractPermissions(user),
      preferences: extractPreferences(user)
    },
    tokens
  };
}

export async function refresh(input: z.infer<typeof refreshSchema>, context: AuthContext = {}) {
  if (!input.refreshToken) throw new ApiError(401, "Missing refresh token");
  let payload: ReturnType<typeof verifyRefreshToken>;
  try {
    payload = verifyRefreshToken(input.refreshToken);
  } catch {
    throw new ApiError(401, "Invalid refresh token");
  }
  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    include: { roleAssignments: { include: { role: true } } }
  });

  if (!user || user.organizationId !== payload.org || !payload.sid) {
    await recordAuditLog({
      ...context,
      organizationId: payload.org,
      actorUserId: payload.sub,
      action: "auth.refresh",
      status: "FAILURE",
      metadata: { reason: "invalid_payload" }
    });
    throw new ApiError(401, "Invalid refresh token");
  }

  const session = await prisma.session.findFirst({
    where: {
      id: payload.sid,
      userId: user.id,
      organizationId: user.organizationId
    }
  });

  if (session?.revokedAt && await compareOpaqueToken(input.refreshToken, session.refreshTokenHash)) {
    await prisma.session.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() }
    });
    await prisma.user.update({ where: { id: user.id }, data: { refreshTokenHash: null } });
    await recordAuditLog({
      ...context,
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: "auth.refresh_reuse_detected",
      status: "FAILURE",
      entityType: "Session",
      entityId: session.id,
      metadata: { reason: "rotated_token_reused" }
    });
    throw new ApiError(401, "Invalid refresh token");
  }

  if (!session || session.revokedAt || session.expiresAt <= new Date()) {
    await recordAuditLog({
      ...context,
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: "auth.refresh",
      status: "FAILURE",
      entityType: "Session",
      entityId: payload.sid,
      metadata: { reason: session?.revokedAt ? "revoked_session" : "missing_or_expired_session" }
    });
    throw new ApiError(401, "Invalid refresh token");
  }

  if (!(await compareOpaqueToken(input.refreshToken, session.refreshTokenHash))) {
    await prisma.session.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() }
    });
    await prisma.user.update({ where: { id: user.id }, data: { refreshTokenHash: null } });
    await recordAuditLog({
      ...context,
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: "auth.refresh_reuse_detected",
      status: "FAILURE",
      entityType: "Session",
      entityId: session.id
    });
    throw new ApiError(401, "Invalid refresh token");
  }

  const tokenUser = {
    id: user.id,
    organizationId: user.organizationId,
    email: user.email,
    roles: extractRoles(user)
  };

  await recordAuditLog({
    ...context,
    organizationId: user.organizationId,
    actorUserId: user.id,
    action: "auth.refresh",
    entityType: "Session",
    entityId: session.id
  });

  await prisma.session.update({
    where: { id: session.id },
    data: {
      revokedAt: new Date(),
      lastUsedAt: new Date()
    }
  });

  return issueSession(tokenUser, { ...context, organizationId: user.organizationId, actorUserId: user.id });
}

export async function logoutSession(refreshToken: string | undefined, context: AuthContext = {}) {
  if (!refreshToken) return;
  try {
    const payload = verifyRefreshToken(refreshToken);
    const session = await prisma.session.findFirst({
      where: { id: payload.sid, userId: payload.sub, organizationId: payload.org }
    });
    if (!session) return;
    await prisma.session.update({ where: { id: session.id }, data: { revokedAt: new Date(), lastUsedAt: new Date() } });
    await prisma.user.update({ where: { id: session.userId }, data: { refreshTokenHash: null } });
    await recordAuditLog({
      ...context,
      organizationId: session.organizationId,
      actorUserId: session.userId,
      action: "auth.logout",
      entityType: "Session",
      entityId: session.id
    });
  } catch {
    // Logout is intentionally idempotent for stale or malformed cookies.
  }
}

export async function verifyEmail(input: z.infer<typeof verifyEmailSchema>) {
  const users = await prisma.user.findMany({
    where: { emailVerificationTokenHash: { not: null }, emailVerifiedAt: null }
  });
  const user = await Promise.all(users.map(async (candidate) => ((await compareOpaqueToken(input.token, candidate.emailVerificationTokenHash)) ? candidate : null))).then((matches) => matches.find(Boolean));

  if (!user) {
    throw new ApiError(400, "Invalid verification token");
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      emailVerifiedAt: new Date(),
      emailVerificationTokenHash: null
    }
  });
  await recordAuditLog({
    organizationId: user.organizationId,
    actorUserId: user.id,
    action: "auth.email_verified",
    entityType: "User",
    entityId: user.id
  });
}

export async function resendVerification(input: z.infer<typeof resendVerificationSchema>) {
  const user = await prisma.user.findFirst({
    where: { email: input.email, organization: { slug: input.organizationSlug }, emailVerifiedAt: null, isActive: true }
  });
  if (!user) return { accepted: true };
  const token = createOpaqueToken();
  await prisma.user.update({ where: { id: user.id }, data: { emailVerificationTokenHash: await hashOpaqueToken(token) } });
  await sendMail({
    to: user.email,
    organizationId: user.organizationId,
    recipientUserId: user.id,
    template: "email-verification",
    subject: "Verify your IBMS account",
    html: `<p><a href="${env.APP_ORIGIN.split(",")[0]?.trim()}/login?verifyToken=${encodeURIComponent(token)}">Verify your email address</a></p>`
  });
  return { accepted: true };
}

export async function forgotPassword(input: z.infer<typeof forgotPasswordSchema>) {
  const user = await prisma.user.findFirst({
    where: {
      email: input.email,
      organization: input.organizationSlug ? { slug: input.organizationSlug } : undefined
    }
  });

  if (!user) {
    return { accepted: true };
  }

  const token = createOpaqueToken();
  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordResetTokenHash: await hashOpaqueToken(token),
      passwordResetExpiresAt: new Date(Date.now() + 1000 * 60 * 60)
    }
  });

  await sendMail({
    to: user.email,
    subject: "Reset your IBMS password",
    html: `<p><a href="${env.APP_ORIGIN.split(",")[0]?.trim()}/login?resetToken=${encodeURIComponent(token)}">Reset your IBMS password</a></p><p>This link expires in one hour.</p>`
  });

  return {
    accepted: true,
    resetToken: isProduction ? undefined : token
  };
}

export async function resetPassword(input: z.infer<typeof resetPasswordSchema>, context: AuthContext = {}) {
  const candidates = await prisma.user.findMany({
    where: { passwordResetTokenHash: { not: null }, passwordResetExpiresAt: { gt: new Date() } }
  });
  const user = await Promise.all(candidates.map(async (candidate) => ((await compareOpaqueToken(input.token, candidate.passwordResetTokenHash)) ? candidate : null))).then((matches) => matches.find(Boolean));

  if (!user) {
    throw new ApiError(400, "Invalid or expired password reset token");
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await bcrypt.hash(input.password, 12),
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null,
      refreshTokenHash: null
    }
  });
  await prisma.session.updateMany({
    where: { userId: user.id, revokedAt: null },
    data: { revokedAt: new Date() }
  });
  await recordAuditLog({
    ...context,
    organizationId: user.organizationId,
    actorUserId: user.id,
    action: "auth.password_reset",
    entityType: "User",
    entityId: user.id
  });
}

export async function acceptInvitation(input: z.infer<typeof acceptInvitationSchema>, context: AuthContext = {}) {
  const invitations = await prisma.userInvitation.findMany({
    where: {
      status: "PENDING",
      expiresAt: { gt: new Date() }
    }
  });
  const invitation = await Promise.all(invitations.map(async (candidate) => ((await compareOpaqueToken(input.token, candidate.tokenHash)) ? candidate : null))).then((matches) => matches.find(Boolean));

  if (!invitation) {
    throw new ApiError(400, "Invalid or expired invitation token");
  }

  const existingUser = await prisma.user.findFirst({
    where: {
      organizationId: invitation.organizationId,
      email: invitation.email
    }
  });
  if (existingUser) {
    throw new ApiError(409, "A user with this email already exists");
  }

  const result = await prisma.$transaction(async (tx) => {
    const role = await tx.role.findUnique({
      where: {
        organizationId_name: {
          organizationId: invitation.organizationId,
          name: invitation.roleName
        }
      }
    });
    if (!role) throw new ApiError(500, "Invitation role no longer exists");

    const user = await tx.user.create({
      data: {
        organizationId: invitation.organizationId,
        email: invitation.email,
        name: input.name,
        passwordHash: await bcrypt.hash(input.password, 12),
        emailVerifiedAt: new Date(),
        roleAssignments: { create: [{ roleId: role.id }] }
      },
      include: { roleAssignments: { include: { role: true } }, organization: true }
    });

    await tx.userInvitation.update({
      where: { id: invitation.id },
      data: {
        status: "ACCEPTED",
        acceptedAt: new Date(),
        acceptedById: user.id
      }
    });

    await tx.notification.create({
      data: {
        organizationId: invitation.organizationId,
        userId: user.id,
        title: "Welcome to IBMS",
        body: "Your account is ready.",
        type: "INFO",
        actionUrl: "/dashboard"
      }
    });

    return user;
  });

  const tokenUser = {
    id: result.id,
    organizationId: result.organizationId,
    email: result.email,
    roles: extractRoles(result)
  };
  const tokens = await issueSession(tokenUser, {
    ...context,
    organizationId: result.organizationId,
    actorUserId: result.id
  });

  await recordAuditLog({
    ...context,
    organizationId: result.organizationId,
    actorUserId: result.id,
    action: "user.invitation_accepted",
    entityType: "User",
    entityId: result.id,
    metadata: { email: result.email, invitationId: invitation.id }
  });

  return {
    user: {
      id: result.id,
      name: result.name,
      email: result.email,
      emailVerifiedAt: result.emailVerifiedAt,
      organization: result.organization,
      roles: tokenUser.roles,
      permissions: extractPermissions(result),
      preferences: extractPreferences(result)
    },
    tokens
  };
}

export async function me(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { roleAssignments: { include: { role: true } }, organization: true }
  });

  if (!user) {
    throw new ApiError(404, "User not found");
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    avatarUrl: user.avatarUrl,
    emailVerifiedAt: user.emailVerifiedAt,
    organization: user.organization,
    roles: extractRoles(user),
    permissions: extractPermissions(user),
    preferences: extractPreferences(user)
  };
}
