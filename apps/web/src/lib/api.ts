export type ApiEnvelope<T> = { data: T };

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:4000/api";
export const apiBaseUrl = API_URL;

type RequestOptions = Omit<RequestInit, "body"> & {
  token?: string | null;
  body?: unknown;
};

export class ApiClientError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly details?: unknown
  ) {
    super(message);
  }
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}) {
  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json");
  if (options.token) headers.set("Authorization", `Bearer ${options.token}`);

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      credentials: "include",
      headers,
      body: typeof options.body === "string" ? options.body : options.body ? JSON.stringify(options.body) : undefined
    });
  } catch (error) {
    console.error(`[api] Network error while requesting ${API_URL}${path}`, error);
    throw new ApiClientError("Backend server unavailable. Please start the API server on port 4000.", 0, {
      apiBaseUrl: API_URL,
      path,
      cause: error instanceof Error ? error.message : String(error)
    });
  }

  const contentType = response.headers.get("content-type");
  const payload = contentType?.includes("application/json") ? await response.json() : await response.text();

  if (!response.ok) {
    const message = typeof payload === "object" && payload && "error" in payload
      ? (payload as { error?: { message?: string } }).error?.message
      : undefined;
    const details = typeof payload === "object" && payload && "error" in payload
      ? (payload as { error?: { details?: unknown } }).error?.details
      : payload;
    throw new ApiClientError(message ?? `Request failed with status ${response.status}`, response.status, details);
  }

  return payload as ApiEnvelope<T>;
}

export async function downloadApiFile(path: string, token?: string | null) {
  const response = await fetch(`${API_URL}${path}`, {
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : undefined
  });
  if (!response.ok) throw new ApiClientError(`Download failed with status ${response.status}`, response.status);
  const blob = await response.blob();
  const disposition = response.headers.get("content-disposition");
  const fileName = disposition?.match(/filename="([^"]+)"/)?.[1] ?? "download";
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function buildQuery(params: Record<string, string | number | boolean | undefined>) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== "") query.set(key, String(value));
  });
  const output = query.toString();
  return output ? `?${output}` : "";
}
