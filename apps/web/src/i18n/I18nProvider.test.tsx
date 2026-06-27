import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../state/auth";
import { I18nProvider, useI18n } from "./I18nProvider";

function Probe() {
  const { t, preferences, setLanguage, setCurrency, money } = useI18n();
  return (
    <div>
      <span>{t("dashboard.title")}</span>
      <span>{money(1299.99)}</span>
      <span data-testid="language">{preferences.language}</span>
      <button onClick={() => setLanguage("fr")}>FR</button>
      <button onClick={() => setLanguage("ar")}>AR</button>
      <button onClick={() => setLanguage("es")}>ES</button>
      <button onClick={() => setCurrency("MAD")}>MAD</button>
    </div>
  );
}

function renderProbe() {
  return render(<AuthProvider><I18nProvider><Probe /></I18nProvider></AuthProvider>);
}

describe("internationalization preferences", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.dir = "ltr";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: "Missing refresh token" } }), { status: 401, headers: { "Content-Type": "application/json" } })));
  });

  it("switches English to French, Arabic RTL, and Spanish instantly", async () => {
    renderProbe();
    await userEvent.click(screen.getByRole("button", { name: "FR" }));
    expect(screen.getByText("Tableau de bord")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "AR" }));
    expect(screen.getByText("لوحة التحكم")).toBeInTheDocument();
    expect(document.documentElement.dir).toBe("rtl");
    await userEvent.click(screen.getByRole("button", { name: "ES" }));
    expect(screen.getByText("Panel")).toBeInTheDocument();
    expect(document.documentElement.dir).toBe("ltr");
  });

  it("updates currency instantly and restores local fallback", async () => {
    const first = renderProbe();
    await userEvent.click(screen.getByRole("button", { name: "MAD" }));
    expect(screen.getByText("1,299.99 DH")).toBeInTheDocument();
    first.unmount();
    renderProbe();
    await waitFor(() => expect(screen.getByText("1,299.99 DH")).toBeInTheDocument());
    expect(JSON.parse(localStorage.getItem("ibms.preferences") ?? "{}").currency).toBe("MAD");
  });
});
