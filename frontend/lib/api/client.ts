"use client";

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const supabase = getSupabaseBrowserClient();
  if (supabase && !headers.has("Authorization")) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) headers.set("Authorization", `Bearer ${data.session.access_token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${apiBase}${path}`, { ...init, headers, cache: "no-store" });
  } catch {
    throw new ApiError("APIに接続できません。バックエンドの起動状態を確認してください。", 0);
  }

  if (response.status === 204) return undefined as T;
  const contentType = response.headers.get("content-type") ?? "";
  const result: unknown = contentType.includes("application/json")
    ? await response.json().catch(() => null)
    : await response.text().catch(() => "");

  if (!response.ok) {
    const body = typeof result === "object" && result !== null ? (result as { error?: { code?: string; message?: string; request_id?: string }; detail?: unknown }) : undefined;
    const apiMessage = body?.error?.message ?? (typeof body?.detail === "string" ? body.detail : undefined);
    const message = apiMessage
      ? apiMessage
      : response.status === 401
        ? "この操作にはログインが必要です。"
        : `API request failed (${response.status})`;
    throw new ApiError(message, response.status, body?.error?.code, body?.error?.request_id);
  }
  return result as T;
}

export function jsonBody(value: unknown): string {
  return JSON.stringify(value);
}

export function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  return apiRequest<T>(path, { method, ...(body === undefined ? {} : { body: jsonBody(body) }) });
}

