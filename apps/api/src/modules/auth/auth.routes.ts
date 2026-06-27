import { Router } from "express";
import type { Request } from "express";
import { asyncHandler, ok } from "../../lib/http.js";
import { requireAuth } from "../../middleware/auth.js";
import { authRateLimit } from "../../middleware/security.js";
import { clearRefreshCookie, readRefreshCookie, setRefreshCookie } from "../../services/auth-cookie.service.js";
import { validate } from "../../middleware/validate.js";
import { acceptInvitationSchema, forgotPasswordSchema, loginSchema, refreshSchema, registerSchema, resendVerificationSchema, resetPasswordSchema, verifyEmailSchema } from "./auth.schemas.js";
import * as authService from "./auth.service.js";
import * as securityService from "../security/security.service.js";
import { passkeyAuthenticationOptionsSchema, passkeyAuthenticationVerifySchema } from "../security/security.schemas.js";

export const authRouter = Router();

function authContext(req: Request) {
  return {
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
    requestId: req.requestId
  };
}

authRouter.post("/register", authRateLimit, validate({ body: registerSchema }), asyncHandler(async (req, res) => {
  const result = await authService.register(req.body, authContext(req));
  if (result.tokens) {
    setRefreshCookie(res, result.tokens.refreshToken);
  }
  ok(res, { ...result, tokens: result.tokens ? { accessToken: result.tokens.accessToken } : undefined }, 201);
}));

authRouter.post("/login", authRateLimit, validate({ body: loginSchema }), asyncHandler(async (req, res) => {
  const result = await authService.login(req.body, authContext(req));
  setRefreshCookie(res, result.tokens.refreshToken);
  ok(res, { ...result, tokens: { accessToken: result.tokens.accessToken } });
}));

authRouter.post("/passkeys/options", authRateLimit, validate({ body: passkeyAuthenticationOptionsSchema }), asyncHandler(async (req, res) => {
  ok(res, await securityService.passkeyAuthenticationOptions(req.body));
}));

authRouter.post("/passkeys/verify", authRateLimit, validate({ body: passkeyAuthenticationVerifySchema }), asyncHandler(async (req, res) => {
  const result = await authService.loginWithPasskey(req.body, authContext(req));
  setRefreshCookie(res, result.tokens.refreshToken);
  ok(res, { ...result, tokens: { accessToken: result.tokens.accessToken } });
}));

authRouter.post("/refresh", validate({ body: refreshSchema }), asyncHandler(async (req, res) => {
  try {
    const result = await authService.refresh({ refreshToken: readRefreshCookie(req) }, authContext(req));
    setRefreshCookie(res, result.refreshToken);
    ok(res, { accessToken: result.accessToken });
  } catch (error) {
    clearRefreshCookie(res);
    throw error;
  }
}));

authRouter.post("/logout", asyncHandler(async (req, res) => {
  await authService.logoutSession(readRefreshCookie(req), authContext(req));
  clearRefreshCookie(res);
  ok(res, { success: true });
}));

authRouter.post("/verify-email", validate({ body: verifyEmailSchema }), asyncHandler(async (req, res) => {
  await authService.verifyEmail(req.body);
  ok(res, { success: true });
}));

authRouter.post("/resend-verification", authRateLimit, validate({ body: resendVerificationSchema }), asyncHandler(async (req, res) => {
  ok(res, await authService.resendVerification(req.body));
}));

authRouter.post("/forgot-password", authRateLimit, validate({ body: forgotPasswordSchema }), asyncHandler(async (req, res) => {
  ok(res, await authService.forgotPassword(req.body));
}));

authRouter.post("/reset-password", authRateLimit, validate({ body: resetPasswordSchema }), asyncHandler(async (req, res) => {
  await authService.resetPassword(req.body, authContext(req));
  ok(res, { success: true });
}));

authRouter.post("/accept-invitation", authRateLimit, validate({ body: acceptInvitationSchema }), asyncHandler(async (req, res) => {
  const result = await authService.acceptInvitation(req.body, authContext(req));
  setRefreshCookie(res, result.tokens.refreshToken);
  ok(res, { ...result, tokens: { accessToken: result.tokens.accessToken } }, 201);
}));

authRouter.get("/me", requireAuth, asyncHandler(async (req, res) => {
  ok(res, await authService.me(req.user!.id));
}));
