import { supabase } from "./supabase";

const BASE = `${import.meta.env.VITE_API_BASE_URL || "http://localhost:4000/api/v1"}/platform`;

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

type Query = Record<string, string | number | undefined>;

async function request<T>(method: string, path: string, body?: unknown, query?: Query): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const isForm = body instanceof FormData;
  const response = await fetch(`${BASE}${path}${params.size ? `?${params}` : ""}`, {
    method,
    headers: {
      Authorization: `Bearer ${data.session?.access_token ?? ""}`,
      // The browser sets the multipart boundary itself.
      ...(body !== undefined && !isForm ? { "Content-Type": "application/json" } : {}),
    },
    body: isForm ? body : body !== undefined ? JSON.stringify(body) : undefined,
  }).catch(() => {
    throw new ApiError("Could not reach the server.", 0);
  });

  if (response.status === 204) return undefined as T;
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      payload?.error?.message ?? "Something went wrong. Please try again.",
      response.status,
      payload?.error?.fields,
    );
  }
  return payload as T;
}

export const api = {
  get: <T>(path: string, query?: Query) => request<T>("GET", path, undefined, query),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body ?? {}),
  patch: <T>(path: string, body: unknown) => request<T>("PATCH", path, body),
  put: <T>(path: string, body: unknown) => request<T>("PUT", path, body),
  delete: <T>(path: string) => request<T>("DELETE", path),
};

export async function uploadBranding(clientId: string, kind: "logo" | "icon", file: File) {
  const form = new FormData();
  form.set("file", file);
  return api.put<{ url: string }>(`/clients/${clientId}/branding/${kind}`, form);
}
