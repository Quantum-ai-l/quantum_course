"use client";

import { useTranslations } from "next-intl";
import { ApiError } from "./api";

/** Текст ошибки по машинному коду `code` (ТЗ фронтенда, раздел 6). */
export function useApiErrorText() {
  const t = useTranslations("errors");
  return (err: unknown): string => {
    const code = err instanceof ApiError ? err.code : "UNKNOWN";
    return t.has(code) ? t(code) : t("UNKNOWN");
  };
}
