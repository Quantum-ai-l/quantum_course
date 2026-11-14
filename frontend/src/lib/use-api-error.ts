"use client";

import { useTranslations } from "next-intl";
import { ApiError } from "./api";

/** Ошибка Better Auth на клиенте: { code?, message?, status }. */
type AuthClientError = { code?: string; status?: number } | null | undefined;

/** Текст ошибки FastAPI по машинному коду `code` (ТЗ фронтенда, раздел 6). */
export function useApiErrorText() {
  const t = useTranslations("errors");
  return (err: unknown): string => {
    const code = err instanceof ApiError ? err.code : "UNKNOWN";
    return t.has(code) ? t(code) : t("UNKNOWN");
  };
}

/** Текст ошибки Better Auth: по коду, для 429 — общий «слишком много попыток». */
export function useAuthErrorText() {
  const t = useTranslations("errors");
  return (err: AuthClientError): string => {
    if (err?.status === 429) return t("TOO_MANY_REQUESTS");
    const code = err?.code ?? "UNKNOWN";
    return t.has(code) ? t(code) : t("UNKNOWN");
  };
}
