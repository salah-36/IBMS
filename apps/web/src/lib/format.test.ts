import { beforeEach, describe, expect, it } from "vitest";
import { configureFormatting, defaultPreferences, formatCurrency, formatLocalizedDate, getCurrencySymbol } from "./format";

describe("locale-aware formatting", () => {
  beforeEach(() => configureFormatting(defaultPreferences));

  it("formats every supported currency without losing cents", () => {
    expect(formatCurrency(1299.99, "USD", "en")).toBe("$1,299.99");
    expect(formatCurrency(1299.99, "EUR", "fr")).toContain("1\u202f299,99");
    expect(formatCurrency(1299.99, "MAD", "en")).toBe("1,299.99 DH");
    expect(formatCurrency(1299.99, "GBP", "en")).toBe("£1,299.99");
  });

  it("returns expandable centralized symbols", () => {
    expect(getCurrencySymbol("USD", "en")).toBe("$");
    expect(getCurrencySymbol("MAD", "ar")).toBe("DH");
  });

  it("formats dates using language, timezone, and date preference", () => {
    const value = new Date("2026-06-08T12:00:00.000Z");
    expect(formatLocalizedDate(value, { language: "en", currency: "USD", timezone: "UTC", dateFormat: "short" })).toMatch(/6\/8\/26/);
    expect(formatLocalizedDate(value, { language: "fr", currency: "EUR", timezone: "UTC", dateFormat: "long" })).toContain("juin");
  });
});
