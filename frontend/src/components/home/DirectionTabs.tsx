"use client";

import { useRef, useState } from "react";
import type { CatalogItem } from "@/lib/content";
import { CourseCard } from "./CourseCard";

type Tab = { slug: string; title: string };

/**
 * Вкладки направлений (WAI-ARIA tabs): карточки всех направлений уже на странице,
 * переключение — без перезагрузки; активная вкладка пишется в ?direction= через replaceState.
 */
export function DirectionTabs({
  tabs,
  initial,
  courses,
  label,
}: {
  tabs: Tab[];
  initial: string;
  courses: Record<string, CatalogItem[]>;
  label: string;
}) {
  const [active, setActive] = useState(tabs.some((t) => t.slug === initial) ? initial : (tabs[0]?.slug ?? ""));
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  const select = (slug: string, focus = false) => {
    setActive(slug);
    const url = new URL(window.location.href);
    url.searchParams.set("direction", slug);
    window.history.replaceState(window.history.state, "", url);
    if (focus) refs.current[slug]?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent, index: number) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (step) {
      e.preventDefault();
      select(tabs[(index + step + tabs.length) % tabs.length]!.slug, true);
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      select(tabs[e.key === "Home" ? 0 : tabs.length - 1]!.slug, true);
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <div role="tablist" aria-label={label} className="flex gap-8 overflow-x-auto overflow-y-hidden border-b border-line">
        {tabs.map((tab, i) => {
          const selected = tab.slug === active;
          return (
            <button
              key={tab.slug}
              ref={(el) => {
                refs.current[tab.slug] = el;
              }}
              role="tab"
              type="button"
              id={`tab-${tab.slug}`}
              aria-selected={selected}
              aria-controls={`panel-${tab.slug}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => select(tab.slug)}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={`-mb-px h-11 shrink-0 whitespace-nowrap border-b-2 font-medium ${
                selected ? "border-primary font-medium text-ink" : "border-transparent text-muted hover:text-ink"
              }`}
            >
              {tab.title}
            </button>
          );
        })}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.slug}
          role="tabpanel"
          id={`panel-${tab.slug}`}
          aria-labelledby={`tab-${tab.slug}`}
          hidden={tab.slug !== active}
        >
          <ul className="grid gap-4 md:grid-cols-2">
            {(courses[tab.slug] ?? []).map((c) => (
              <li key={c.slug}>
                <CourseCard course={c} variant="compact" />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
