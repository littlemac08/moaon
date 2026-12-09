"use client";

export type AccountUser = { id: string; email: string };
export const sessionInvalidated = "moaon-session-invalidated";

export class AccountRequestError extends Error {
  constructor(message: string, public status: number, public code?: string) {
    super(message);
  }
}

type Options = { method?: "GET" | "POST" | "PUT"; body?: unknown; accountId?: string; signal?: AbortSignal };

export async function accountFetch<T>(path: string, options: Options = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.accountId) headers["X-Moaon-Account"] = options.accountId;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  options.signal?.addEventListener("abort", cancel, { once: true });
  if (options.signal?.aborted) cancel();
  const timeout = setTimeout(cancel, 25_000);
  try {
    const response = await fetch("/api/account/" + path, {
      method: options.method ?? "GET", headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      credentials: "same-origin", redirect: "error", cache: "no-store", signal: controller.signal,
    });
    const data = response.headers.get("content-type")?.includes("application/json")
      ? await response.json() : null;
    if (!response.ok || !data) {
      if (options.accountId && (response.status === 401 || data?.code === "account_changed")) {
        window.dispatchEvent(new CustomEvent(sessionInvalidated, { detail: options.accountId }));
      }
      throw new AccountRequestError(typeof data?.error === "string" ? data.error : "계정 서버에 연결할 수 없어요.",
        response.ok ? 503 : response.status, data?.code);
    }
    return data as T;
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", cancel);
  }
}
