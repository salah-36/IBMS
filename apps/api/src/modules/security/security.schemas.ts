import { z } from "zod";

export const mfaEnableSchema = z.object({
  factorId: z.string().min(1),
  code: z.string().min(6).max(12)
});

export const mfaDisableSchema = z.object({
  code: z.string().min(6).max(24)
});

export const passkeyRegistrationVerifySchema = z.object({
  challengeId: z.string().min(1),
  deviceName: z.string().trim().min(2).max(80).optional(),
  response: z.record(z.unknown())
});

export const passkeyAuthenticationOptionsSchema = z.object({
  email: z.string().email().toLowerCase(),
  organizationSlug: z.string().trim().min(2)
});

export const passkeyAuthenticationVerifySchema = z.object({
  challengeId: z.string().min(1),
  response: z.record(z.unknown())
});
