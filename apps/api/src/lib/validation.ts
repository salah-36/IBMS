import { z } from "zod";

export function emptyStringToUndefined(value: unknown) {
  return value === "" ? undefined : value;
}

export const optionalTrimmedString = z.preprocess(
  emptyStringToUndefined,
  z.string().trim().optional()
);

export const optionalId = z.preprocess(
  emptyStringToUndefined,
  z.string().min(1).optional()
);

export const optionalEmail = z.preprocess(
  emptyStringToUndefined,
  z.string().email().toLowerCase().optional()
);

export const optionalUrl = z.preprocess(
  emptyStringToUndefined,
  z.string().url().optional()
);

export const optionalDate = z.preprocess(
  emptyStringToUndefined,
  z.coerce.date().optional()
);
