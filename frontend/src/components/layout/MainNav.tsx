"use client";

import { Menu } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/routing";
import { Dropdown, menuItemClass } from "./Dropdown";

export const NAV = [
  { href: "/disciplines", key: "disciplines" },
  // «Лабораторные» (/labs) временно скрыты из шапки: лабораторных в курсе пока нет.
  // Страница работает, в меню кабинета (AppNav) пункт остаётся.
  { href: "/composer", key: "composer" },
  { href: "/glossary", key: "glossary" },
  { href: "/library", key: "library" },
] as const;

function useActive() {
  const pathname = usePathname();
  return (href: string) => pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Основная навигация: текущий раздел — синий текст и линия 2 px снизу.
 * Пункты не переносятся; на экранах уже 1280 px вся навигация уходит в меню (MobileNav).
 */
export function MainNav() {
  const t = useTranslations("nav");
  const isActive = useActive();
  return (
    <nav aria-label={t("main")} className="hidden h-full items-stretch gap-6 xl:flex">
      {NAV.map(({ href, key }) => {
        const active = isActive(href);
        return (
          <Link
            key={key}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center whitespace-nowrap border-b-2 ${
              active ? "border-primary font-medium text-ink" : "border-transparent text-text hover:text-primary"
            }`}
          >
            {t(key)}
          </Link>
        );
      })}
    </nav>
  );
}

/** Кнопка «Меню» для экранов уже 1280 px: те же пункты списком. */
export function MobileNav() {
  const t = useTranslations("nav");
  const isActive = useActive();
  return (
    <div className="xl:hidden">
      <Dropdown
        label={t("menu")}
        align="left"
        trigger={
          <>
            <Menu aria-hidden="true" size={20} strokeWidth={1.5} />
            <span className="hidden sm:inline">{t("menu")}</span>
          </>
        }
      >
        {(close) => (
          <nav aria-label={t("main")} className="flex flex-col">
            {NAV.map(({ href, key }) => (
              <Link
                key={key}
                href={href}
                onClick={close}
                aria-current={isActive(href) ? "page" : undefined}
                className={`${menuItemClass} ${isActive(href) ? "font-medium text-ink" : ""}`}
              >
                {t(key)}
              </Link>
            ))}
          </nav>
        )}
      </Dropdown>
    </div>
  );
}
