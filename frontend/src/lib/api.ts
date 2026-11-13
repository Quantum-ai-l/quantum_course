/**
 * API-клиент.
 * - access-токен хранится только в памяти (ТЗ фронтенда, раздел 6);
 * - refresh-токен лежит в HttpOnly-cookie, браузер отправляет его сам;
 * - на 401 клиент один раз вызывает /auth/refresh (одновременные запросы ждут
 *   один и тот же refresh) и повторяет запрос.
 */

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";

export type User = {
  id: string;
  email: string;
  full_name: string;
  role: "student" | "teacher" | "admin";
  locale: "kk" | "ru" | "en";
};

export type TokenResponse = { access_token: string; expires_in: number; user: User };

export type FieldError = { field: string; code: string; message?: string };

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    public errors: FieldError[] = [],
  ) {
    super(code);
  }
}

let accessToken: string | null = null;
let refreshing: Promise<TokenResponse | null> | null = null;
let onAuthLost: (() => void) | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function setOnAuthLost(fn: (() => void) | null) {
  onAuthLost = fn;
}

async function parseError(res: Response): Promise<ApiError> {
  try {
    const body = await res.json();
    return new ApiError(res.status, body.code ?? "UNKNOWN", body.errors ?? []);
  } catch {
    return new ApiError(res.status, res.status >= 500 ? "SERVER_ERROR" : "UNKNOWN");
  }
}

/** Обновить пару токенов. Возвращает null, если сессии нет. */
export function refreshSession(): Promise<TokenResponse | null> {
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, { method: "POST", credentials: "include" });
      if (!res.ok) return null;
      const data = (await res.json()) as TokenResponse;
      accessToken = data.access_token;
      return data;
    } catch {
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

type Options = { method?: string; body?: unknown; retry?: boolean };

export async function api<T>(path: string, { method = "GET", body, retry = true }: Options = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers,
      credentials: "include",
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR");
  }

  if (res.status === 401 && retry && accessToken) {
    const fresh = await refreshSession();
    if (fresh) return api<T>(path, { method, body, retry: false });
    accessToken = null;
    onAuthLost?.();
  }
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
