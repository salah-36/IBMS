import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "./ConfirmDialog";
import { ToastProvider, useToast } from "./ToastProvider";
import { formatMoney } from "../lib/format";
import { AuthProvider } from "../state/auth";
import { I18nProvider } from "../i18n/I18nProvider";

function Providers({ children }: { children: React.ReactNode }) {
  return <AuthProvider><I18nProvider>{children}</I18nProvider></AuthProvider>;
}

function ToastTrigger() {
  const toast = useToast();
  return <button onClick={() => toast.success("Saved successfully.")}>Save</button>;
}

describe("security-sensitive UX", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: "Missing refresh token" } }), { status: 401, headers: { "Content-Type": "application/json" } })));
  });

  it("requires an explicit confirmation before a destructive action", async () => {
    const confirm = vi.fn();
    const cancel = vi.fn();
    render(<Providers><ConfirmDialog open title="Delete record?" description="This cannot be undone." confirmLabel="Delete" onCancel={cancel} onConfirm={confirm} /></Providers>);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(confirm).toHaveBeenCalledOnce();
  });

  it("announces successful actions through a status toast", async () => {
    render(<Providers><ToastProvider><ToastTrigger /></ToastProvider></Providers>);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("status")).toHaveTextContent("Saved successfully.");
  });

  it("preserves cents in displayed currency", () => {
    expect(formatMoney(49.99, "USD")).toBe("$49.99");
    expect(formatMoney(1299.5, "USD")).toBe("$1,299.50");
  });
});
