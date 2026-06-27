import { Router } from "express";
import { asyncHandler, created, ok } from "../../lib/http.js";
import { requireAuth } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { mfaDisableSchema, mfaEnableSchema, passkeyRegistrationVerifySchema } from "./security.schemas.js";
import * as securityService from "./security.service.js";

export const securityRouter = Router();

securityRouter.use(requireAuth);

function auditContext(req: import("express").Request) {
  return {
    organizationId: req.user!.organizationId,
    actorUserId: req.user!.id,
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
    requestId: req.requestId
  };
}

securityRouter.get("/", asyncHandler(async (req, res) => {
  ok(res, await securityService.getSecurityProfile(req.user!.organizationId, req.user!.id));
}));

securityRouter.post("/mfa/setup", asyncHandler(async (req, res) => {
  created(res, await securityService.setupMfa(req.user!.organizationId, req.user!.id, auditContext(req)));
}));

securityRouter.post("/mfa/enable", validate({ body: mfaEnableSchema }), asyncHandler(async (req, res) => {
  ok(res, await securityService.enableMfa(req.user!.organizationId, req.user!.id, req.body, auditContext(req)));
}));

securityRouter.post("/mfa/disable", validate({ body: mfaDisableSchema }), asyncHandler(async (req, res) => {
  ok(res, await securityService.disableMfa(req.user!.organizationId, req.user!.id, req.body, auditContext(req)));
}));

securityRouter.post("/passkeys/options", asyncHandler(async (req, res) => {
  ok(res, await securityService.passkeyRegistrationOptions(req.user!.organizationId, req.user!.id));
}));

securityRouter.post("/passkeys/verify", validate({ body: passkeyRegistrationVerifySchema }), asyncHandler(async (req, res) => {
  created(res, await securityService.verifyPasskeyRegistration(req.user!.organizationId, req.user!.id, req.body, auditContext(req)));
}));
