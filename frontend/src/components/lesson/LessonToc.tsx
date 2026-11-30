"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type { TocItem } from "@/lib/demo";

/**
 * «На этой странице» (экран 7): текущий раздел подсвечивается по прокрутке (IntersectionObserver).
 * Раздел считается текущим, когда его заголовок прошёл верхнюю треть экрана.
 */
export function LessonToc({ items }: { items: TocItem[] }) {
  const t = useTranslations("lesson");
  const [active, setActive] = useState(items[0]?.id ?? "");

  useEffect(() => {
    const headings = items.map((i) => document.getElementById(i.id)).filter((h): h is HTMLElement => Boolean(h));
    if (headings.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "0px 0px -66% 0px" },
    );
    headings.forEach((h) => observer.observe(h));
    return () => observer.disconnect();
  }, [items]);

  if (items.length === 0) return null;

  return (
    <nav aria-label={t("onThisPage")} className="flex flex-col gap-2">
      <p className="text-label uppercase text-muted">{t("onThisPage")}</p>
      <ul className="flex flex-col">
        {items.map((i) => (
          <li key={i.id}>
            <a
              href={`#${i.id}`}
              aria-current={i.id === active ? "location" : undefined}
              className={`block border-l-2 py-1 text-code ${i.level === 3 ? "pl-6" : "pl-4"} ${
                i.id === active ? "border-primary text-primary" : "border-line text-muted hover:text-ink"
              }`}
            >
              {i.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
