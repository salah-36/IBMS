import { FormEvent, useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Building2, Lock, Mail, UserPlus } from "lucide-react";
import { apiRequest } from "../lib/api";
import { useAuth } from "../state/auth";
import { useI18n } from "../i18n/I18nProvider";
import type { Language } from "../lib/format";

export function LoginPage() {
  const auth = useAuth();
  const { t, preferences, setLanguage } = useI18n();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState<"login" | "register" | "forgot" | "reset" | "verify">(() => new URLSearchParams(location.search).get("mode") === "register" ? "register" : "login");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState("");
  const [loading, setLoading] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const verificationToken = params.get("verifyToken");
    const passwordResetToken = params.get("resetToken");
    if (passwordResetToken) {
      setResetToken(passwordResetToken);
      setMode("reset");
    }
    if (!verificationToken) return;
    setLoading(true);
    apiRequest("/auth/verify-email", { method: "POST", body: { token: verificationToken } })
      .then(() => setMessage(t("login.emailVerified")))
      .catch((caught) => setError(caught instanceof Error ? caught.message : t("login.authFailed")))
      .finally(() => setLoading(false));
  }, [location.search, t]);

  if (auth.accessToken) {
    return <Navigate to="/dashboard" replace />;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      if (mode === "login") {
        await auth.login({
          email: String(form.get("email")),
          password: String(form.get("password")),
          organizationSlug: String(form.get("organizationSlug") || "") || undefined,
          mfaCode: String(form.get("mfaCode") || "") || undefined,
          recoveryCode: String(form.get("recoveryCode") || "") || undefined
        });
      } else if (mode === "register") {
        const registration = await auth.register({
          organizationName: String(form.get("organizationName")),
          name: String(form.get("name")),
          email: String(form.get("email")),
          password: String(form.get("password")),
          acceptTerms: true,
          acceptPrivacy: true
        });
        if (registration.requiresEmailVerification) {
          setMode("login");
          setMessage(t("login.verifyEmail"));
          return;
        }
      } else if (mode === "forgot") {
        const result = await apiRequest<{ accepted: boolean; resetToken?: string }>("/auth/forgot-password", { method: "POST", body: { email: String(form.get("email")), organizationSlug: String(form.get("organizationSlug") || "") || undefined } });
        setResetToken(result.data.resetToken ?? "");
        setMode("reset");
        setMessage(t("login.resetAccepted"));
        return;
      } else if (mode === "verify") {
        await apiRequest("/auth/resend-verification", { method: "POST", body: { email: String(form.get("email")), organizationSlug: String(form.get("organizationSlug")) } });
        setMode("login");
        setMessage(t("login.verificationResent"));
        return;
      } else {
        await apiRequest("/auth/reset-password", { method: "POST", body: { token: String(form.get("token")), password: String(form.get("password")) } });
        setMode("login");
        setMessage(t("login.resetDone"));
        return;
      }
      navigate((location.state as { from?: string } | null)?.from ?? "/dashboard", { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("login.authFailed"));
    } finally {
      setLoading(false);
    }
  }

  async function onPasskeyLogin() {
    if (!formRef.current) return;
    const form = new FormData(formRef.current);
    setError(null);
    setLoading(true);
    try {
      await auth.passkeyLogin({
        email: String(form.get("email")),
        organizationSlug: String(form.get("organizationSlug"))
      });
      navigate((location.state as { from?: string } | null)?.from ?? "/dashboard", { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("login.authFailed"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <select className="absolute end-4 top-4 h-10 rounded-md border border-slate-200 bg-white px-3 text-sm font-semibold" aria-label={t("preferences.language")} value={preferences.language} onChange={(event) => setLanguage(event.target.value as Language)}>
        <option value="en">EN</option><option value="fr">FR</option><option value="ar">AR</option><option value="es">ES</option>
      </select>
      <section className="grid w-full max-w-5xl overflow-hidden rounded-lg border border-slate-200 bg-white shadow-soft lg:grid-cols-[1.1fr_0.9fr]">
        <div className="hidden bg-slate-950 p-10 text-white lg:flex lg:flex-col lg:justify-between">
          <div>
            <div className="flex h-11 w-11 items-center justify-center rounded-md bg-white text-sm font-bold text-slate-950">IB</div>
            <h1 className="mt-8 max-w-md text-4xl font-semibold leading-tight">{t("login.hero")}</h1>
          </div>
          <div className="grid grid-cols-3 gap-3 text-sm">
            <div className="rounded-md bg-white/10 p-3">CRM</div>
            <div className="rounded-md bg-white/10 p-3">{t("nav.inventory")}</div>
            <div className="rounded-md bg-white/10 p-3">{t("nav.ai")}</div>
          </div>
        </div>

        <div className="p-6 sm:p-10">
          <div className="mb-8">
            <p className="text-sm font-semibold uppercase tracking-wide text-blue-700">{mode === "login" ? t("login.welcome") : mode === "register" ? t("login.createWorkspace") : t("login.recovery")}</p>
            <h2 className="mt-2 text-2xl font-semibold text-slate-950">{mode === "login" ? t("login.signInTitle") : mode === "register" ? t("login.startTitle") : mode === "forgot" ? t("login.requestResetTitle") : mode === "verify" ? t("login.resendVerificationTitle") : t("login.newPasswordTitle")}</h2>
          </div>

          <form ref={formRef} className="space-y-4" onSubmit={onSubmit}>
            {mode === "register" ? (
              <>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-slate-700">{t("login.organization")}</span>
                  <div className="relative">
                    <Building2 className="pointer-events-none absolute left-3 top-3 text-slate-400" size={18} />
                    <input className="field pl-10" name="organizationName" autoComplete="organization" required />
                  </div>
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-slate-700">{t("login.name")}</span>
                  <div className="relative">
                    <UserPlus className="pointer-events-none absolute left-3 top-3 text-slate-400" size={18} />
                    <input className="field pl-10" name="name" autoComplete="name" required />
                  </div>
                </label>
              </>
            ) : mode !== "reset" ? (
              <label className="block">
                <span className="mb-1 block text-sm font-medium text-slate-700">{t("login.slug")}</span>
                <div className="relative">
                  <Building2 className="pointer-events-none absolute left-3 top-3 text-slate-400" size={18} />
                  <input className="field pl-10" name="organizationSlug" autoComplete="organization" />
                </div>
              </label>
            ) : null}

            {mode !== "reset" ? <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">{t("login.email")}</span>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-3 text-slate-400" size={18} />
                <input className="field pl-10" name="email" type="email" autoComplete="email" required />
              </div>
            </label> : <label className="block"><span className="mb-1 block text-sm font-medium text-slate-700">{t("login.resetToken")}</span><input className="field" name="token" defaultValue={resetToken} autoComplete="one-time-code" required /></label>}

            {["login", "register", "reset"].includes(mode) ? <label className="block">
              <span className="mb-1 block text-sm font-medium text-slate-700">{t("login.password")}</span>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-3 text-slate-400" size={18} />
                <input className="field pl-10" name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required />
              </div>
            </label> : null}

            {mode === "register" ? (
              <div className="space-y-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                <label className="flex items-start gap-2"><input className="mt-1" type="checkbox" name="acceptTerms" required /><span>I agree to the <Link className="font-semibold text-blue-700 hover:text-blue-900" to="/legal/terms">Terms of Service</Link>.</span></label>
                <label className="flex items-start gap-2"><input className="mt-1" type="checkbox" name="acceptPrivacy" required /><span>I acknowledge the <Link className="font-semibold text-blue-700 hover:text-blue-900" to="/legal/privacy">Privacy Policy</Link>.</span></label>
              </div>
            ) : null}

            {mode === "login" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-slate-700">{t("login.mfa")}</span>
                  <input className="field" name="mfaCode" inputMode="numeric" autoComplete="one-time-code" placeholder={t("login.optional")} />
                </label>
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-slate-700">{t("login.recoveryCode")}</span>
                  <input className="field" name="recoveryCode" autoComplete="one-time-code" placeholder={t("login.optional")} />
                </label>
              </div>
            ) : null}

            {error ? <p className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p> : null}
            {message ? <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{message}</p> : null}
            <button className="btn-primary w-full" disabled={loading}>
              {loading ? t("common.working") : mode === "login" ? t("login.signIn") : mode === "register" ? t("login.createWorkspace") : mode === "forgot" ? t("login.requestReset") : mode === "verify" ? t("login.resendVerification") : t("login.resetPassword")}
            </button>
            {mode === "login" ? <button className="btn-secondary w-full" type="button" disabled={loading} onClick={onPasskeyLogin}>Sign in with passkey</button> : null}
          </form>

          <div className="mt-5 flex flex-wrap gap-4">
            <button className="text-sm font-medium text-blue-700 hover:text-blue-900" onClick={() => setMode(mode === "login" ? "register" : "login")}>{mode === "login" ? t("login.createOrganization") : t("login.back")}</button>
            {mode === "login" ? <button className="text-sm font-medium text-slate-600 hover:text-slate-950" onClick={() => setMode("forgot")}>{t("login.forgot")}</button> : null}
            {mode === "login" ? <button className="text-sm font-medium text-slate-600 hover:text-slate-950" onClick={() => setMode("verify")}>{t("login.resendVerification")}</button> : null}
          </div>
          <div className="mt-6 border-t border-slate-200 pt-5 text-xs text-slate-500">
            <Link className="font-medium hover:text-slate-950" to="/">Back to website</Link>
            <span className="mx-2">·</span>
            <Link className="font-medium hover:text-slate-950" to="/legal/privacy">Privacy</Link>
            <span className="mx-2">·</span>
            <Link className="font-medium hover:text-slate-950" to="/legal/terms">Terms</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
