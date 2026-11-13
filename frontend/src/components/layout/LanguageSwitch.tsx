"use client";

import { useLocale } from "next-intl";
import { usePathname, useRouter, routing } from "@/i18n/routing";

const LABELS: Record<string, string> = { kk: "ҚАЗ", ru: "РУС", en: "ENG" };
const ORDER = ["kk", "ru", "en"] as const;

export function LanguageSwitch() {
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();

  return (
    <div role="group" aria-label="Language" className="flex font-mono text-label">
      {ORDER.filter((l) => routing.locales.includes(l)).map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={l === locale}
          onClick={() => router.replace(pathname, { locale: l })}
          className={`px-2 py-1 ${l === locale ? "font-medium text-primary" : "text-muted hover:text-ink"}`}
        >
          {LABELS[l]}
        </button>
      ))}
    </div>
  );
}
