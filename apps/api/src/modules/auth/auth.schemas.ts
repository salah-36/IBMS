import { z } from "zod";

const password = z
  .string()
  .min(10)
  .max(128)
  .regex(/[A-Z]/, "Password must contain an uppercase letter")
  .regex(/[a-z]/, "Password must contain a lowercase letter")
  .regex(/[0-9]/, "Password must contain a number")
  .regex(/[^A-Za-z0-9]/, "Password must contain a symbol");

export const registerSchema = z.object({
  organizationName: z.string().trim().min(2),
  name: z.string().trim().min(2),
  email: z.string().email().toLowerCase(),
  password,
  acceptTerms: z.literal(true, { errorMap: () => ({ message: "You must accept the Terms of Service" }) }),
  acceptPrivacy: z.literal(true, { errorMap: () => ({ message: "You must acknowledge the Privacy Policy" }) })
});

export const loginSchema = z.object({
  email: z.string().email().toLowerCase(),
  password: z.string().min(1),
  organizationSlug: z.string().trim().min(2).optional(),
  mfaCode: z.string().trim().min(6).max(12).optional(),
  recoveryCode: z.string().trim().min(8).max(32).optional()
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(20).optional()
});

export const verifyEmailSchema = z.object({
  token: z.string().min(20)
});

export const resendVerificationSchema = z.object({
  email: z.string().email().toLowerCase(),
  organizationSlug: z.string().trim().min(2)
});

export const forgotPasswordSchema = z.object({
  email: z.string().email().toLowerCase(),
  organizationSlug: z.string().trim().min(2).optional()
});

export const resetPasswordSchema = z.object({
  token: z.string().min(20),
  password
});

export const acceptInvitationSchema = z.object({
  token: z.string().min(20),
  name: z.string().trim().min(2),
  password
});
