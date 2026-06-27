export type Language = "en" | "fr" | "ar" | "es";
export type Currency = "USD" | "EUR" | "MAD" | "GBP";
export type DateFormat = "short" | "medium" | "long";

export type UserPreferences = {
  language: Language;
  currency: Currency;
  timezone: string;
  dateFormat: DateFormat;
};

export const defaultPreferences: UserPreferences = {
  language: "en",
  currency: "USD",
  timezone: "UTC",
  dateFormat: "medium"
};

export const localeByLanguage: Record<Language, string> = {
  en: "en-US",
  fr: "fr-FR",
  ar: "ar-MA",
  es: "es-ES"
};

let activePreferences = defaultPreferences;

export function configureFormatting(preferences: UserPreferences) {
  activePreferences = preferences;
}

export function getActivePreferences() {
  return activePreferences;
}

export function formatCurrency(
  value: number | string | null | undefined,
  currency: Currency = activePreferences.currency,
  language: Language = activePreferences.language
) {
  const numericValue = Number(value ?? 0);
  if (currency === "MAD") {
    return `${new Intl.NumberFormat(localeByLanguage[language], {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(numericValue)} DH`;
  }
  return new Intl.NumberFormat(localeByLanguage[language], {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(numericValue);
}

export function getCurrencySymbol(currency: Currency = activePreferences.currency, language: Language = activePreferences.language) {
  if (currency === "MAD") return "DH";
  return new Intl.NumberFormat(localeByLanguage[language], {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol"
  }).formatToParts(0).find((part) => part.type === "currency")?.value ?? currency;
}

// Kept for existing modules; user preferences intentionally take priority over organization defaults.
export function formatMoney(value: number | string | null | undefined, _legacyCurrency?: string) {
  return formatCurrency(value);
}

export function formatNumber(value: number | string | null | undefined, language: Language = activePreferences.language) {
  return new Intl.NumberFormat(localeByLanguage[language]).format(Number(value ?? 0));
}

export function formatLocalizedDate(
  value: string | Date | null | undefined,
  preferences: UserPreferences = activePreferences
) {
  if (!value) return "";
  const options: Intl.DateTimeFormatOptions = preferences.dateFormat === "short"
    ? { year: "2-digit", month: "numeric", day: "numeric" }
    : preferences.dateFormat === "long"
      ? { year: "numeric", month: "long", day: "numeric", weekday: "long" }
      : { year: "numeric", month: "short", day: "numeric" };
  return new Intl.DateTimeFormat(localeByLanguage[preferences.language], {
    ...options,
    timeZone: preferences.timezone
  }).format(new Date(value));
}

export function formatDate(value: string | Date | null | undefined) {
  return formatLocalizedDate(value) || "—";
}

export function cx(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}
