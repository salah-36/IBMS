import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
  type Base64URLString,
  type RegistrationResponseJSON
} from "@simplewebauthn/server";
import { prisma } from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { ApiError } from "../../lib/errors.js";
import { recordAuditLog, type AuditContext } from "../../services/audit.service.js";
import { base32Secret, compareRecoveryCode, createRecoveryCodes, decryptSecret, encryptSecret, hashRecoveryCode, otpauthUrl, qrDataUrl, verifyTotp } from "../../services/mfa.service.js";
import type { z } from "zod";
import type { mfaDisableSchema, mfaEnableSchema, passkeyAuthenticationOptionsSchema, passkeyAuthenticationVerifySchema, passkeyRegistrationVerifySchema } from "./security.schemas.js";

export async function getSecurityProfile(organizationId: string, userId: string) {
  const [mfaFactors, recoveryCount, passkeys, ssoIdentities] = await Promise.all([
    prisma.mfaFactor.findMany({ where: { organizationId, userId }, orderBy: { createdAt: "desc" }, select: { id: true, label: true, status: true, enabledAt: true, lastUsedAt: true, createdAt: true } }),
    prisma.recoveryCode.count({ where: { organizationId, userId, usedAt: null } }),
    prisma.passkeyCredential.findMany({ where: { organizationId, userId }, orderBy: { createdAt: "desc" }, select: { id: true, credentialId: true, deviceName: true, transports: true, createdAt: true, lastUsedAt: true } }),
    prisma.ssoIdentity.findMany({ where: { organizationId, userId }, orderBy: { createdAt: "desc" }, select: { id: true, provider: true, email: true, createdAt: true, lastLoginAt: true } })
  ]);

  return { mfaFactors, recoveryCodesRemaining: recoveryCount, passkeys, ssoIdentities };
}

export async function setupMfa(organizationId: string, userId: string, context: AuditContext) {
  const user = await prisma.user.findFirst({ where: { id: userId, organizationId } });
  if (!user) throw new ApiError(404, "User not found");

  const secret = base32Secret();
  const url = otpauthUrl(user.email, secret);
  const factor = await prisma.mfaFactor.create({
    data: {
      organizationId,
      userId,
      secretHash: encryptSecret(secret),
      status: "PENDING"
    }
  });

  await recordAuditLog({
    ...context,
    organizationId,
    actorUserId: userId,
    action: "security.mfa_setup_started",
    entityType: "MfaFactor",
    entityId: factor.id
  });

  return { factorId: factor.id, secret, otpauthUrl: url, qrCodeDataUrl: await qrDataUrl(url) };
}

export async function enableMfa(organizationId: string, userId: string, input: z.infer<typeof mfaEnableSchema>, context: AuditContext) {
  const factor = await prisma.mfaFactor.findFirst({ where: { id: input.factorId, organizationId, userId, status: "PENDING" } });
  if (!factor) throw new ApiError(404, "Pending MFA setup not found");
  const secret = decryptSecret(factor.secretHash);
  if (!verifyTotp(secret, input.code)) throw new ApiError(400, "Invalid MFA code");

  const recoveryCodes = createRecoveryCodes();
  await prisma.$transaction([
    prisma.mfaFactor.update({
      where: { id: factor.id },
      data: { status: "ACTIVE", enabledAt: new Date(), lastUsedAt: new Date() }
    }),
    prisma.recoveryCode.deleteMany({ where: { organizationId, userId, usedAt: null } }),
    prisma.recoveryCode.createMany({
      data: await Promise.all(recoveryCodes.map(async (code) => ({
        organizationId,
        userId,
        codeHash: await hashRecoveryCode(code)
      })))
    })
  ]);

  await recordAuditLog({
    ...context,
    organizationId,
    actorUserId: userId,
    action: "security.mfa_enabled",
    entityType: "MfaFactor",
    entityId: factor.id
  });

  return { recoveryCodes };
}

export async function disableMfa(organizationId: string, userId: string, input: z.infer<typeof mfaDisableSchema>, context: AuditContext) {
  const factors = await prisma.mfaFactor.findMany({ where: { organizationId, userId, status: "ACTIVE" } });
  const accepted = factors.some((factor) => verifyTotp(decryptSecret(factor.secretHash), input.code));
  if (!accepted) throw new ApiError(400, "Invalid MFA code");

  await prisma.$transaction([
    prisma.mfaFactor.updateMany({ where: { organizationId, userId, status: "ACTIVE" }, data: { status: "DISABLED" } }),
    prisma.recoveryCode.deleteMany({ where: { organizationId, userId } })
  ]);

  await recordAuditLog({
    ...context,
    organizationId,
    actorUserId: userId,
    action: "security.mfa_disabled"
  });

  return { success: true };
}

export async function verifySecondFactor(organizationId: string, userId: string, code?: string | null, recoveryCode?: string | null) {
  const factors = await prisma.mfaFactor.findMany({ where: { organizationId, userId, status: "ACTIVE" } });
  if (!factors.length) return true;
  if (!code && !recoveryCode) throw new ApiError(428, "MFA code required");

  if (code) {
    const match = factors.find((factor) => verifyTotp(decryptSecret(factor.secretHash), code));
    if (match) {
      await prisma.mfaFactor.update({ where: { id: match.id }, data: { lastUsedAt: new Date() } });
      return true;
    }
  }

  if (recoveryCode) {
    const candidates = await prisma.recoveryCode.findMany({ where: { organizationId, userId, usedAt: null } });
    for (const candidate of candidates) {
      if (await compareRecoveryCode(recoveryCode, candidate.codeHash)) {
        await prisma.recoveryCode.update({ where: { id: candidate.id }, data: { usedAt: new Date() } });
        return true;
      }
    }
  }

  throw new ApiError(401, "Invalid MFA code");
}

const challengeLifetimeMs = 5 * 60 * 1000;

function transports(value: unknown): AuthenticatorTransportFuture[] | undefined {
  return Array.isArray(value) ? value as AuthenticatorTransportFuture[] : undefined;
}

async function createChallenge(organizationId: string, userId: string, type: "REGISTRATION" | "AUTHENTICATION", challenge: string) {
  await prisma.webAuthnChallenge.deleteMany({ where: { userId, type, OR: [{ usedAt: { not: null } }, { expiresAt: { lte: new Date() } }] } });
  return prisma.webAuthnChallenge.create({
    data: { organizationId, userId, type, challenge, expiresAt: new Date(Date.now() + challengeLifetimeMs) }
  });
}

async function activeChallenge(challengeId: string, type: "REGISTRATION" | "AUTHENTICATION", organizationId?: string, userId?: string) {
  const challenge = await prisma.webAuthnChallenge.findFirst({
    where: { id: challengeId, type, organizationId, userId, usedAt: null, expiresAt: { gt: new Date() } }
  });
  if (!challenge) throw new ApiError(401, "Passkey challenge is invalid or expired");
  return challenge;
}

export async function passkeyRegistrationOptions(organizationId: string, userId: string) {
  const user = await prisma.user.findFirst({
    where: { id: userId, organizationId, isActive: true },
    include: { passkeys: true }
  });
  if (!user) throw new ApiError(404, "User not found");
  const options = await generateRegistrationOptions({
    rpName: env.WEBAUTHN_RP_NAME,
    rpID: env.WEBAUTHN_RP_ID,
    userName: user.email,
    userDisplayName: user.name,
    userID: new TextEncoder().encode(user.id),
    attestationType: "none",
    authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
    excludeCredentials: user.passkeys.map((passkey) => ({
      id: passkey.credentialId as Base64URLString,
      transports: transports(passkey.transports)
    }))
  });
  const challenge = await createChallenge(organizationId, userId, "REGISTRATION", options.challenge);
  return { challengeId: challenge.id, options };
}

export async function verifyPasskeyRegistration(organizationId: string, userId: string, input: z.infer<typeof passkeyRegistrationVerifySchema>, context: AuditContext) {
  const challenge = await activeChallenge(input.challengeId, "REGISTRATION", organizationId, userId);
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: input.response as unknown as RegistrationResponseJSON,
      expectedChallenge: challenge.challenge,
      expectedOrigin: env.WEBAUTHN_ORIGIN,
      expectedRPID: env.WEBAUTHN_RP_ID,
      requireUserVerification: true
    });
  } catch {
    throw new ApiError(401, "Passkey registration could not be verified");
  }
  if (!verification.verified) throw new ApiError(401, "Passkey registration could not be verified");
  const consumed = await prisma.webAuthnChallenge.updateMany({ where: { id: challenge.id, usedAt: null }, data: { usedAt: new Date() } });
  if (consumed.count !== 1) throw new ApiError(401, "Passkey challenge has already been used");
  const credential = verification.registrationInfo.credential;
  const passkey = await prisma.passkeyCredential.create({
    data: {
      organizationId,
      userId,
      credentialId: credential.id,
      publicKey: Buffer.from(credential.publicKey).toString("base64url"),
      counter: credential.counter,
      deviceName: input.deviceName,
      transports: credential.transports ?? []
    }
  });

  await recordAuditLog({
    ...context,
    organizationId,
    actorUserId: userId,
    action: "security.passkey_registered",
    entityType: "PasskeyCredential",
    entityId: passkey.id
  });

  return passkey;
}

export async function passkeyAuthenticationOptions(input: z.infer<typeof passkeyAuthenticationOptionsSchema>) {
  const user = await prisma.user.findFirst({
    where: { email: input.email, organization: { slug: input.organizationSlug }, isActive: true },
    include: { passkeys: true }
  });
  if (!user?.passkeys.length) throw new ApiError(401, "Passkey login is unavailable for this account");
  const options = await generateAuthenticationOptions({
    rpID: env.WEBAUTHN_RP_ID,
    userVerification: "required",
    allowCredentials: user.passkeys.map((passkey) => ({
      id: passkey.credentialId as Base64URLString,
      transports: transports(passkey.transports)
    }))
  });
  const challenge = await createChallenge(user.organizationId, user.id, "AUTHENTICATION", options.challenge);
  return { challengeId: challenge.id, options };
}

export async function verifyPasskeyAuthentication(input: z.infer<typeof passkeyAuthenticationVerifySchema>) {
  const challenge = await activeChallenge(input.challengeId, "AUTHENTICATION");
  const response = input.response as unknown as AuthenticationResponseJSON;
  const passkey = await prisma.passkeyCredential.findFirst({
    where: { organizationId: challenge.organizationId, userId: challenge.userId, credentialId: response.id }
  });
  if (!passkey) throw new ApiError(401, "Passkey login could not be verified");
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge.challenge,
      expectedOrigin: env.WEBAUTHN_ORIGIN,
      expectedRPID: env.WEBAUTHN_RP_ID,
      requireUserVerification: true,
      credential: {
        id: passkey.credentialId as Base64URLString,
        publicKey: Buffer.from(passkey.publicKey, "base64url"),
        counter: passkey.counter,
        transports: transports(passkey.transports)
      }
    });
  } catch {
    throw new ApiError(401, "Passkey login could not be verified");
  }
  if (!verification.verified) throw new ApiError(401, "Passkey login could not be verified");
  const consumed = await prisma.webAuthnChallenge.updateMany({ where: { id: challenge.id, usedAt: null }, data: { usedAt: new Date() } });
  if (consumed.count !== 1) throw new ApiError(401, "Passkey challenge has already been used");
  await prisma.passkeyCredential.update({
    where: { id: passkey.id },
    data: { counter: verification.authenticationInfo.newCounter, lastUsedAt: new Date() }
  });
  return { userId: challenge.userId, organizationId: challenge.organizationId };
}
