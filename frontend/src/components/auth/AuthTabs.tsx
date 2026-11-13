"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/routing";

/** Вкладки «Вход» / «Регистрация» — подчёркнутый текст, не кнопки. */
export function AuthTabs() {
  const t = useTranslations("auth");
  const pathname = usePathname();
  const tabs = [
    { href: "/login", label: t("tabLogin") },
    { href: "/register", label: t("tabRegister") },
  ] as const;

  return (
    <nav aria-label={t("tabsLabel")} className="mb-12 flex gap-6 border-b border-line">
      {tabs.map((tab) => {
        const active = pathname === tab.href;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`-mb-px border-b-2 pb-2 font-medium ${
              active ? "border-primary text-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
