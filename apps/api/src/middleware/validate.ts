import type { NextFunction, Request, Response } from "express";
import type { ZodTypeAny } from "zod";

type Schemas = {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
};

export function validate(schemas: Schemas) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (schemas.body) {
      req.body = schemas.body.parse(req.body);
    }
    if (schemas.query) {
      Object.defineProperty(req, "query", {
        value: schemas.query.parse(req.query) as Request["query"],
        writable: true,
        enumerable: true,
        configurable: true
      });
    }
    if (schemas.params) {
      req.params = schemas.params.parse(req.params);
    }
    next();
  };
}
