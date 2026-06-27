import type { NextFunction, Request, Response } from "express";

export type AsyncRequestHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

export function asyncHandler(handler: AsyncRequestHandler) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

export function ok<T>(res: Response, data: T, status = 200) {
  res.status(status).json({ data });
}

export function created<T>(res: Response, data: T) {
  ok(res, data, 201);
}
