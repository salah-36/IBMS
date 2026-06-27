import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { ApiError } from "../lib/errors.js";
import { isProduction } from "../config/env.js";
import { logger } from "../services/logger.service.js";
import { captureException } from "../services/observability.service.js";

export function notFoundHandler(req: Request, _res: Response, next: NextFunction) {
  next(new ApiError(404, `Route ${req.method} ${req.path} not found`));
}

export function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction) {
  if (error instanceof ZodError) {
    return res.status(422).json({
      error: {
        message: "Validation failed",
        details: error.flatten(),
        requestId: req.requestId
      }
    });
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    const message = error.code === "P2002" ? "A record with this unique field already exists" : "Database request failed";
    logger.warn("database_request_failed", { requestId: req.requestId, code: error.code, path: req.originalUrl });
    return res.status(409).json({ error: { message, code: error.code, requestId: req.requestId } });
  }

  if (error instanceof ApiError) {
    if (error.statusCode >= 500) {
      logger.error("api_error", { requestId: req.requestId, statusCode: error.statusCode, message: error.message, path: req.originalUrl });
    }
    return res.status(error.statusCode).json({
      error: {
        message: error.message,
        details: error.details,
        requestId: req.requestId
      }
    });
  }

  logger.error("unhandled_error", {
    requestId: req.requestId,
    path: req.originalUrl,
    error: error instanceof Error ? { name: error.name, message: error.message, stack: error.stack } : String(error)
  });
  captureException(error, {
    requestId: req.requestId,
    path: req.originalUrl,
    method: req.method,
    organizationId: req.user?.organizationId,
    userId: req.user?.id
  });
  return res.status(500).json({
    error: {
      message: "Internal server error",
      details: isProduction ? undefined : String(error),
      requestId: req.requestId
    }
  });
}
