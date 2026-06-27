import { z } from "zod";

export const supportedLanguages = ["en", "fr", "ar", "es"] as const;
export const supportedCurrencies = ["USD", "EUR", "MAD", "GBP"] as const;
export const supportedDateFormats = ["short", "medium", "long"] as const;

export const preferencesUpdateSchema = z.object({
  language: z.enum(supportedLanguages),
  currency: z.enum(supportedCurrencies),
  timezone: z.string().trim().min(1).max(100).refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, "Invalid timezone"),
  dateFormat: z.enum(supportedDateFormats)
});
