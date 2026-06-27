export type BillingInterval = "monthly" | "quarterly" | "annual";

export type BillingPlanPricing = {
  monthlyPrice: string;
  quarterlyPrice: string;
  annualPrice: string;
};

export const billingIntervals: Array<{ value: BillingInterval; label: string; shortLabel: string; months: number }> = [
  { value: "monthly", label: "Monthly", shortLabel: "1 Month", months: 1 },
  { value: "quarterly", label: "Quarterly", shortLabel: "3 Months", months: 3 },
  { value: "annual", label: "Annual", shortLabel: "1 Year", months: 12 }
];

export function billingPrice(plan: BillingPlanPricing, interval: BillingInterval) {
  if (interval === "quarterly") return Number(plan.quarterlyPrice);
  if (interval === "annual") return Number(plan.annualPrice);
  return Number(plan.monthlyPrice);
}

export function monthlyEquivalent(plan: BillingPlanPricing, interval: BillingInterval) {
  const months = billingIntervals.find((option) => option.value === interval)?.months ?? 1;
  return billingPrice(plan, interval) / months;
}

export function savingsPercentage(plan: BillingPlanPricing, interval: BillingInterval) {
  if (interval === "monthly") return 0;
  const months = billingIntervals.find((option) => option.value === interval)?.months ?? 1;
  return Math.round((1 - billingPrice(plan, interval) / (Number(plan.monthlyPrice) * months)) * 100);
}
