"use client";

import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { Link } from "@/i18n/routing";

/**
 * Термин в тексте занятия (ТЗ фронтенда, 4.3): фиолетовый с пунктирным подчёркиванием,
 * подсказка открывается по наведению, фокусу и нажатию, закрывается по Esc и уходу курсора.
 * В подсказке — определение и ссылка в глоссарий.
 */
export function TermTooltip({
  slug,
  title,
  definition,
  children,
}: {
  slug: string;
  title: string;
  definition: string;
  children: React.ReactNode;
}) {
  const t = useTranslations("lesson");
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const id = useId();
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setOpen(true);
  };
  // Небольшая задержка, чтобы курсор успел перейти с термина на подсказку
  const hide = () => {
    if (pinned) return;
    closeTimer.current = setTimeout(() => setOpen(false), 150);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setPinned(false);
      }
    };
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) {
        setOpen(false);
        setPinned(false);
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  return (
    <span ref={root} className="relative inline" onMouseEnter={show} onMouseLeave={hide}>
      <button
        type="button"
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onFocus={show}
        onBlur={hide}
        onClick={() => {
          setPinned((p) => !p);
          setOpen(true);
        }}
        className="inline cursor-help border-b border-dotted border-quantum text-quantum"
      >
        {children}
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          className="absolute left-0 top-full z-20 mt-2 flex w-90 flex-col gap-2 rounded border border-line bg-white p-4 text-left text-base font-normal not-italic text-text"
        >
          <span className="font-serif text-h4 font-semibold text-ink">{title}</span>
          <span>{definition}</span>
          <Link href={`/glossary/${slug}`} className="text-label uppercase text-primary hover:underline">
            {t("toGlossary")}
          </Link>
        </span>
      )}
    </span>
  );
}
