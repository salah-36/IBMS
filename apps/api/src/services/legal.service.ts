export const CURRENT_LEGAL_VERSION = "2026-06-11";

export const requiredLegalDocuments = [
  { key: "terms", title: "Terms of Service", version: CURRENT_LEGAL_VERSION, required: true },
  { key: "privacy", title: "Privacy Policy", version: CURRENT_LEGAL_VERSION, required: true }
] as const;

export const publicLegalDocuments = [
  ...requiredLegalDocuments,
  { key: "cookies", title: "Cookie Policy", version: CURRENT_LEGAL_VERSION, required: false },
  { key: "refunds", title: "Refund Policy", version: CURRENT_LEGAL_VERSION, required: false },
  { key: "cancellation", title: "Cancellation Policy", version: CURRENT_LEGAL_VERSION, required: false },
  { key: "dpa", title: "Data Processing Agreement", version: CURRENT_LEGAL_VERSION, required: false }
] as const;
