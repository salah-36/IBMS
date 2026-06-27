import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "../state/auth";
import { ProtectedRoute } from "./ProtectedRoute";

describe("ProtectedRoute", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: "Missing refresh token" } }), { status: 401, headers: { "Content-Type": "application/json" } })));
  });

  it("redirects anonymous users to login", async () => {
    render(
      <MemoryRouter initialEntries={["/crm"]}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<div>Login Screen</div>} />
            <Route path="/crm" element={<ProtectedRoute><div>Private CRM</div></ProtectedRoute>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText("Login Screen")).toBeInTheDocument();
    expect(screen.queryByText("Private CRM")).not.toBeInTheDocument();
  });
});
