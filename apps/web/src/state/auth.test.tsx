import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider, useAuth } from "./auth";

function SessionProbe() {
  const auth = useAuth();
  return <div><span>{auth.user?.email ?? "anonymous"}</span><button onClick={() => void auth.logout()}>Sign out</button></div>;
}

describe("secure browser session handling", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("boots from the HttpOnly refresh cookie and clears local auth state after logout", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { accessToken: "access-token" } }), { status: 200, headers: { "Content-Type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { id: "u1", name: "Employee", email: "employee@example.test", roles: ["EMPLOYEE"], permissions: ["dashboard:read"], organization: { id: "o1", name: "Org", slug: "org", currency: "USD" } } }), { status: 200, headers: { "Content-Type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { success: true } }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    render(<AuthProvider><SessionProbe /></AuthProvider>);
    expect(await screen.findByText("employee@example.test")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(screen.getByText("anonymous")).toBeInTheDocument());
    expect(localStorage.length).toBe(0);
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ credentials: "include" });
    expect(fetchMock.mock.calls[2]?.[0]).toContain("/auth/logout");
  });
});
