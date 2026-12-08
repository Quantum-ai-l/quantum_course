"use client";

import { Lock, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { LinkButton } from "@/components/ui/LinkButton";

/**
 * Гость пытается добавить кубит сверх лимита (ТЗ фронтенда, 5.3): окно в том же виде,
 * что «нет доступа» в курсе — войти или создать аккаунт.
 */
export function QubitLimitDialog({ limit, max, next, onClose }: { limit: number; max: number; next: string; onClose: () => void }) {
  const t = useTranslations("composer.guestLimit");
  const nav = useTranslations("nav");
  const lesson = useTranslations("lesson");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("a, button")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-ink/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="qubit-limit" className="relative w-full max-w-lesson">
        <section className="flex flex-col items-start gap-4 rounded border border-line bg-surface p-6">
          <Lock aria-hidden="true" size={20} strokeWidth={1.5} className="text-muted" />
          <h2 id="qubit-limit" className="font-serif text-h4 font-semibold text-ink">
            {t("title", { limit })}
          </h2>
          <p className="text-muted">{t("text", { limit, max })}</p>
          <div className="flex flex-wrap gap-4">
            <LinkButton href={{ pathname: "/login", query: { next } }}>{nav("login")}</LinkButton>
            <LinkButton href={{ pathname: "/register", query: { next } }} variant="secondary">
              {lesson("register")}
            </LinkButton>
          </div>
        </section>
        <button
          type="button"
          onClick={onClose}
          aria-label={lesson("closeDialog")}
          className="absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center text-muted hover:text-ink"
        >
          <X aria-hidden="true" size={18} strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
}
