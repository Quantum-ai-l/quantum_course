"use client";

import { useEffect } from "react";

/**
 * Возвращает <html lang> к языку страницы. Некоторые расширения браузера (переводчики)
 * меняют lang ещё до загрузки React; экранным чтецам и переносам нужен настоящий язык.
 */
export function HtmlLang({ locale }: { locale: string }) {
  useEffect(() => {
    if (document.documentElement.lang !== locale) document.documentElement.lang = locale;
  }, [locale]);
  return null;
}
