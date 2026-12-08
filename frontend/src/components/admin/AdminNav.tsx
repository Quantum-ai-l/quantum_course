"use client";

import { BookOpen, BookText, Cpu, Layers, History, Library, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/routing";
import { useAdmin } from "./AdminContext";

const ITEMS = [
  { href: "/admin/disciplines", key: "disciplines", icon: BookOpen, also: ["/admin/lessons", "/admin/labs"] },
  { href: "/admin/directions", key: "directions", icon: Layers },
  { href: "/admin/users", key: "users", icon: Users },
  { href: "/admin/devices", key: "devices", icon: Cpu },
  { href: "/admin/glossary", key: "glossary", icon: BookText },
  { href: "/admin/library", key: "library", icon: Library },
  { href: "/admin/audit", key: "audit", icon: History },
] as const;

/** Левая навигация администрирования 240 px (экраны 18, 19). */
export function AdminNav() {
  const t = useTranslations("admin.nav");
  const pathname = usePathname();
  const { isTeacher, reviewCount } = useAdmin();
  // Преподавателю (1.7) — только «Мои курсы»
  const items = isTeacher ? ITEMS.filter((i) => i.key === "disciplines") : ITEMS;
  return (
    <nav aria-label={t("label")} className="border-b border-line bg-surface lg:w-60 lg:shrink-0 lg:border-b-0 lg:border-r">
      <p className="hidden px-6 pt-6 text-label uppercase text-muted lg:block">{t("label")}</p>
      <ul className="flex gap-1 overflow-x-auto px-4 lg:sticky lg:top-15 lg:flex-col lg:gap-0 lg:px-0 lg:py-2">
        {items.map((item) => {
          const prefixes = [item.href, ...("also" in item ? item.also : [])];
          const active = prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
          const Icon = item.icon;
          return (
            <li key={item.key}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex h-11 items-center gap-2 whitespace-nowrap border-b-2 px-2 lg:border-b-0 lg:border-l-2 lg:px-6 ${
                  active ? "border-primary font-medium text-ink lg:bg-white" : "border-transparent text-text hover:text-primary"
                }`}
              >
                <Icon aria-hidden="true" size={16} strokeWidth={1.5} />
                {t(item.key === "disciplines" && isTeacher ? "myCourses" : item.key)}
                {item.key === "disciplines" && !isTeacher && reviewCount > 0 && (
                  <span className="font-mono text-code text-ink" aria-label={t("reviewCount", { count: reviewCount })}>
                    {reviewCount}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
