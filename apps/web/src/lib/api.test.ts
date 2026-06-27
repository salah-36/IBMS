import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClientError, apiRequest } from "./api";

describe("apiRequest", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns a clear backend-unavailable error on network failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    await expect(apiRequest("/health")).rejects.toMatchObject({
      status: 0,
      message: "Backend server unavailable. Please start the API server on port 4000."
    } satisfies Partial<ApiClientError>);
  });

  it("uses server-provided validation messages", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: { message: "Validation failed", details: { fieldErrors: { email: ["Invalid"] } } }
    }), {
      status: 422,
      headers: { "content-type": "application/json" }
    })));

    await expect(apiRequest("/auth/login")).rejects.toMatchObject({
      status: 422,
      message: "Validation failed"
    } satisfies Partial<ApiClientError>);
  });
});
