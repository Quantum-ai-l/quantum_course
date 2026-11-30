"use client";

import { BookOpen, CircuitBoard, FlaskConical, LayoutGrid, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/routing";

const ITEMS = [
  { href: "/dashboard", key: "overview", icon: LayoutGrid, exact: true },
  { href: "/dashboard/courses", key: "courses", icon: BookOpen },
  { href: "/labs", key: "labs", icon: FlaskConical },
  { href: "/dashboard/circuits", key: "circuits", icon: CircuitBoard },
  { href: "/profile", key: "profile", icon: UserRound },
] as const;

/**
 * Левая навигация кабинета 240 px (ТЗ фронтенда, 5.5): одна, без вложенной второй.
 * Текущий пункт — линия 2 px слева и синий текст. На узких экранах — строка вкладок над контентом.
 */
export function AppNav() {
  const t = useTranslations("app.nav");
  const pathname = usePathname();
  return (
    <nav aria-label={t("label")} className="border-b border-line bg-surface lg:w-60 lg:shrink-0 lg:border-b-0 lg:border-r">
      <ul className="flex gap-1 overflow-x-auto px-4 lg:sticky lg:top-15 lg:flex-col lg:gap-0 lg:px-0 lg:py-6">
        {ITEMS.map(({ href, key, icon: Icon, ...rest }) => {
          const exact = "exact" in rest && rest.exact;
          const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={key}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex h-11 items-center gap-2 whitespace-nowrap border-b-2 px-2 lg:border-b-0 lg:border-l-2 lg:px-6 ${
                  active
                    ? "border-primary font-medium text-primary lg:bg-white"
                    : "border-transparent text-text hover:text-primary"
                }`}
              >
                <Icon aria-hidden="true" size={16} strokeWidth={1.5} />
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
