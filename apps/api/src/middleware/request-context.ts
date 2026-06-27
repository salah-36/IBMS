import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { logger } from "../services/logger.service.js";
import { recordHttpMetric } from "../services/metrics.service.js";

export function requestContext(req: Request, res: Response, next: NextFunction) {
  const startedAt = Date.now();
  const incomingRequestId = req.header("x-request-id");
  req.requestId = incomingRequestId && incomingRequestId.length <= 128 ? incomingRequestId : randomUUID();
  req.startedAt = startedAt;
  res.setHeader("x-request-id", req.requestId);

  res.on("finish", () => {
    const durationMs = Date.now() - startedAt;
    recordHttpMetric({
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      durationMs
    });
    logger.info("http_request", {
      requestId: req.requestId,
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      durationMs,
      userId: req.user?.id,
      organizationId: req.user?.organizationId,
      ipAddress: req.ip
    });
  });

  next();
}
