"use client";

import { ArrowRight, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

/**
 * Ссылка на занятие закрытого модуля (ТЗ общее, 3.1): переход не выполняется —
 * открывается окно с тем же экраном «нет доступа» (войти / записаться / сдать задания).
 */
export function LockedLessonLink({ label, children }: { label: string; children: React.ReactNode }) {
  const t = useTranslations("lesson");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("a, button")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 text-right text-primary hover:underline"
      >
        {label}
        <ArrowRight aria-hidden="true" size={16} strokeWidth={1.5} />
      </button>
      {open && (
        <div
          className="fixed inset-0 z-30 flex items-center justify-center bg-ink/40 p-4"
          onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}
        >
          <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="no-access" className="relative w-full max-w-lesson">
            {children}
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t("closeDialog")}
              className="absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center text-muted hover:text-ink"
            >
              <X aria-hidden="true" size={18} strokeWidth={1.5} />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
