/**
 * API-клиент FastAPI (ТЗ фронтенда, раздел 6).
 * - JWT (15 минут) выдаёт Better Auth: authClient.token(); храним только в памяти;
 * - одновременные запросы ждут одно и то же получение токена;
 * - на 401 токен один раз получаем заново и повторяем запрос.
 */
import { authClient } from "./auth-client";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";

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

let cached: { token: string; exp: number } | null = null;
let pending: Promise<string | null> | null = null;

/** Срок действия из полезной нагрузки JWT (секунды). Подпись проверяет сервер. */
function expOf(token: string): number {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return Number(JSON.parse(atob(payload)).exp) || 0;
  } catch {
    return 0;
  }
}

/** JWT для API; null — пользователь не вошёл. */
async function getToken(force = false): Promise<string | null> {
  const now = Date.now() / 1000;
  if (!force && cached && cached.exp - 30 > now) return cached.token;
  pending ??= (async () => {
    try {
      const { data } = await authClient.token();
      cached = data?.token ? { token: data.token, exp: expOf(data.token) } : null;
      return cached?.token ?? null;
    } catch {
      cached = null;
      return null;
    } finally {
      pending = null;
    }
  })();
  return pending;
}

/** Сбросить токен — после выхода или смены пользователя. */
export function clearApiToken() {
  cached = null;
}

async function parseError(res: Response): Promise<ApiError> {
  try {
    const body = await res.json();
    return new ApiError(res.status, body.code ?? "UNKNOWN", body.errors ?? []);
  } catch {
    return new ApiError(res.status, res.status >= 500 ? "SERVER_ERROR" : "UNKNOWN");
  }
}

type Options = { method?: string; body?: unknown; auth?: boolean };

export async function api<T>(path: string, { method = "GET", body, auth = true }: Options = {}): Promise<T> {
  const send = async (token: string | null) => {
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = `Bearer ${token}`;
    try {
      return await fetch(`${API_URL}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, "NETWORK_ERROR");
    }
  };

  const token = auth ? await getToken() : null;
  let res = await send(token);
  if (res.status === 401 && token) {
    res = await send(await getToken(true));
  }
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
