import { Router } from "express";
import { asyncHandler, ok } from "../../lib/http.js";
import { requireAuth, requirePermission } from "../../middleware/auth.js";
import { validate } from "../../middleware/validate.js";
import { fileUploadSchema, idParamsSchema } from "./files.schemas.js";
import * as filesService from "./files.service.js";

export const filesRouter = Router();

filesRouter.use(requireAuth, requirePermission("files:read"));

filesRouter.get("/", asyncHandler(async (req, res) => {
  ok(res, await filesService.listFiles(req.user!.organizationId));
}));

filesRouter.post("/", requirePermission("files:write"), validate({ body: fileUploadSchema }), asyncHandler(async (req, res) => {
  ok(res, await filesService.uploadFile(req.user!.organizationId, req.user!.id, req.body, {
    organizationId: req.user!.organizationId,
    actorUserId: req.user!.id,
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
    requestId: req.requestId
  }), 201);
}));

filesRouter.get("/:id/download", validate({ params: idParamsSchema }), asyncHandler(async (req, res) => {
  const fileId = req.params.id;
  if (typeof fileId !== "string") {
    res.status(400).json({ success: false, message: "File id is required" });
    return;
  }

  const download = await filesService.getFileDownload(req.user!.organizationId, fileId);
  if ("url" in download) {
    res.redirect(download.url);
    return;
  }
  const { asset, stream } = download;
  res.setHeader("Content-Type", asset.mimeType);
  res.setHeader("Content-Length", asset.sizeBytes);
  res.setHeader("Content-Disposition", `attachment; filename="${asset.originalName.replace(/"/g, "")}"`);
  stream.pipe(res);
}));
