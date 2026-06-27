import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { apiRequest } from "../lib/api";
import {
  configureFormatting,
  defaultPreferences,
  formatCurrency,
  formatLocalizedDate,
  formatNumber,
  type Currency,
  type DateFormat,
  type Language,
  type UserPreferences
} from "../lib/format";
import { useAuth } from "../state/auth";
import { ar } from "./locales/ar";
import { en } from "./locales/en";
import { es } from "./locales/es";
import { fr } from "./locales/fr";
import { translatePhrase } from "./phrases";

type TranslationKey = keyof typeof en;
type I18nContextValue = {
  preferences: UserPreferences;
  direction: "ltr" | "rtl";
  t: (key: TranslationKey) => string;
  translate: (value: string) => string;
  translateDocument: () => void;
  setLanguage: (language: Language) => void;
  setCurrency: (currency: Currency) => void;
  updatePreferences: (preferences: UserPreferences) => Promise<void>;
  money: (value: number | string | null | undefined) => string;
  number: (value: number | string | null | undefined) => string;
  date: (value: string | Date | null | undefined) => string;
};

const STORAGE_KEY = "ibms.preferences";
const catalogs = { en, fr, ar, es };
const I18nContext = createContext<I18nContextValue | undefined>(undefined);

function loadFallback(): UserPreferences {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<UserPreferences> | null;
    return value ? { ...defaultPreferences, ...value } : defaultPreferences;
  } catch {
    return defaultPreferences;
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const { user, accessToken } = useAuth();
  const [preferences, setPreferences] = useState<UserPreferences>(() => user?.preferences ?? loadFallback());

  const apply = useCallback((next: UserPreferences) => {
    setPreferences(next);
    configureFormatting(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    document.documentElement.lang = next.language;
    document.documentElement.dir = next.language === "ar" ? "rtl" : "ltr";
  }, []);

  useEffect(() => {
    apply(user?.preferences ?? loadFallback());
  }, [apply, user?.id, user?.preferences]);

  const updatePreferences = useCallback(async (next: UserPreferences) => {
    apply(next);
    if (accessToken) await apiRequest<UserPreferences>("/preferences", { method: "PATCH", token: accessToken, body: next });
  }, [accessToken, apply]);

  const setLanguage = useCallback((language: Language) => apply({ ...preferences, language }), [apply, preferences]);
  const setCurrency = useCallback((currency: Currency) => apply({ ...preferences, currency }), [apply, preferences]);
  const t = useCallback((key: TranslationKey) => catalogs[preferences.language][key] ?? en[key], [preferences.language]);
  const translate = useCallback((value: string) => translatePhrase(value, preferences.language), [preferences.language]);

  const translateDocument = useCallback(() => {
    const attributes = ["placeholder", "aria-label", "title"] as const;
    const translateTree = (root: Node) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
      let node: Node | null = root;
      while (node) {
        if (node.nodeType === Node.TEXT_NODE) {
          const original = node.textContent ?? "";
          const trimmed = original.trim();
          if (trimmed) {
            const next = original.replace(trimmed, translate(trimmed));
            if (next !== original) node.textContent = next;
          }
        } else if (node instanceof HTMLElement) {
          for (const attribute of attributes) {
            const value = node.getAttribute(attribute);
            if (value) {
              const next = translate(value);
              if (next !== value) node.setAttribute(attribute, next);
            }
          }
        }
        node = walker.nextNode();
      }
    };
    translateTree(document.body);
  }, [translate]);

  useEffect(() => {
    const frame = requestAnimationFrame(translateDocument);
    return () => cancelAnimationFrame(frame);
  }, [translateDocument]);

  const value = useMemo<I18nContextValue>(() => ({
    preferences,
    direction: preferences.language === "ar" ? "rtl" : "ltr",
    t,
    translate,
    translateDocument,
    setLanguage,
    setCurrency,
    updatePreferences,
    money: (value) => formatCurrency(value, preferences.currency, preferences.language),
    number: (value) => formatNumber(value, preferences.language),
    date: (value) => formatLocalizedDate(value, preferences)
  }), [preferences, setCurrency, setLanguage, t, translate, translateDocument, updatePreferences]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n must be used inside I18nProvider");
  return context;
}

export type { TranslationKey };
