import { describe, expect, it } from "vitest";
import { billingPrice, monthlyEquivalent, savingsPercentage } from "./billing";

const plan = { monthlyPrice: "25.00", quarterlyPrice: "70.00", annualPrice: "235.00" };

describe("billing interval pricing", () => {
  it("selects database-backed prices for every supported term", () => {
    expect(billingPrice(plan, "monthly")).toBe(25);
    expect(billingPrice(plan, "quarterly")).toBe(70);
    expect(billingPrice(plan, "annual")).toBe(235);
  });

  it("calculates monthly equivalents and savings without frontend price constants", () => {
    expect(monthlyEquivalent(plan, "monthly")).toBe(25);
    expect(monthlyEquivalent(plan, "quarterly")).toBeCloseTo(23.333, 3);
    expect(monthlyEquivalent(plan, "annual")).toBeCloseTo(19.583, 3);
    expect(savingsPercentage(plan, "monthly")).toBe(0);
    expect(savingsPercentage(plan, "quarterly")).toBe(7);
    expect(savingsPercentage(plan, "annual")).toBe(22);
  });
});
