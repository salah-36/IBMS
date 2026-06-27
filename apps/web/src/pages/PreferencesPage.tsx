import { useEffect, useState, type FormEvent } from "react";
import { CalendarDays, Languages, Save, WalletCards } from "lucide-react";
import { SectionHeader } from "../components/SectionHeader";
import { useToast } from "../components/ToastProvider";
import { useI18n } from "../i18n/I18nProvider";
import type { Currency, DateFormat, Language, UserPreferences } from "../lib/format";

const timezones = ["UTC", "Africa/Casablanca", "Europe/Paris", "Europe/London", "America/New_York", "Asia/Dubai"];
const currencies: Currency[] = ["USD", "EUR", "MAD", "GBP"];
const languages: Language[] = ["en", "fr", "ar", "es"];
const dateFormats: DateFormat[] = ["short", "medium", "long"];

export function PreferencesPage() {
  const { preferences, t, money, date, updatePreferences } = useI18n();
  const toast = useToast();
  const [draft, setDraft] = useState<UserPreferences>(preferences);
  const [saving, setSaving] = useState(false);

  useEffect(() => setDraft(preferences), [preferences]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      await updatePreferences(draft);
      toast.success(t("preferences.saved"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("error.generic"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader title={t("preferences.title")} description={t("preferences.description")} />
      <div className="grid gap-5 xl:grid-cols-[1.4fr_0.8fr]">
        <form className="panel p-5" onSubmit={onSubmit}>
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">
              <span className="mb-2 flex items-center gap-2"><Languages size={16} />{t("preferences.language")}</span>
              <select className="field" value={draft.language} onChange={(event) => setDraft({ ...draft, language: event.target.value as Language })}>
                {languages.map((language) => <option key={language} value={language}>{t(`language.${language}` as "language.en")}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">
              <span className="mb-2 flex items-center gap-2"><WalletCards size={16} />{t("preferences.currency")}</span>
              <select className="field" value={draft.currency} onChange={(event) => setDraft({ ...draft, currency: event.target.value as Currency })}>
                {currencies.map((currency) => <option key={currency} value={currency}>{currency}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">
              <span className="mb-2 flex items-center gap-2"><CalendarDays size={16} />{t("preferences.timezone")}</span>
              <select className="field" value={draft.timezone} onChange={(event) => setDraft({ ...draft, timezone: event.target.value })}>
                {timezones.map((timezone) => <option key={timezone}>{timezone}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium text-slate-700">
              <span className="mb-2 flex items-center gap-2"><CalendarDays size={16} />{t("preferences.dateFormat")}</span>
              <select className="field" value={draft.dateFormat} onChange={(event) => setDraft({ ...draft, dateFormat: event.target.value as DateFormat })}>
                {dateFormats.map((format) => <option key={format} value={format}>{t(`preferences.${format}` as "preferences.short")}</option>)}
              </select>
            </label>
          </div>
          <button className="btn-primary mt-6" disabled={saving}>
            <Save size={16} />
            {saving ? t("common.working") : t("preferences.save")}
          </button>
        </form>

        <aside className="panel p-5">
          <h2 className="text-base font-semibold text-slate-950">{t("preferences.preview")}</h2>
          <dl className="mt-5 space-y-5">
            <div><dt className="text-xs font-semibold uppercase text-slate-500">{t("preferences.previewAmount")}</dt><dd className="mt-1 text-2xl font-semibold text-slate-950">{money(1299.99)}</dd></div>
            <div><dt className="text-xs font-semibold uppercase text-slate-500">{t("preferences.previewDate")}</dt><dd className="mt-1 text-base font-semibold text-slate-950">{date(new Date())}</dd></div>
          </dl>
        </aside>
      </div>
    </div>
  );
}
