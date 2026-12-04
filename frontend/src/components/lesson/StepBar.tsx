"use client";

import { Check, CircleCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { Link } from "@/i18n/routing";
import type { LessonStepItem, StepState } from "@/lib/content";

/**
 * Полоска шагов занятия (ТЗ фронтенда, 5.1): плашка 32 px на шаг, состояние — значком
 * и цветом; текущий шаг — обводка 2 px и указатель под плашкой. Стрелки ← → двигают фокус,
 * Enter открывает шаг. Переход — без перезагрузки, адрес `?step=N`.
 * Гостю и незаписанному state приходит null — плашки без состояний.
 */
export function StepBar({
  steps,
  current,
  href,
  lessonDone,
}: {
  steps: LessonStepItem[];
  current: number;
  /** Адрес занятия без `?step` */
  href: string;
  lessonDone: boolean;
}) {
  const t = useTranslations("lesson.steps");
  const listRef = useRef<HTMLOListElement>(null);
  const cur = steps.find((s) => s.number === current);

  // текущий шаг всегда в видимой части полоски
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>('[aria-current="step"]');
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);

  const onKey = (e: React.KeyboardEvent<HTMLOListElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const links = Array.from(listRef.current?.querySelectorAll<HTMLAnchorElement>("a") ?? []);
    const i = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (i < 0) return;
    e.preventDefault();
    links[Math.max(0, Math.min(links.length - 1, i + (e.key === "ArrowRight" ? 1 : -1)))]?.focus();
  };

  const stateText = (s: LessonStepItem) =>
    s.state === null ? t(`kind.${s.kind}`) : t(`state.${s.kind === "question" && s.state === "viewed" ? "new" : s.state}`);

  return (
    <nav aria-label={t("label")} className="flex flex-col gap-2 print:hidden">
      <ol ref={listRef} onKeyDown={onKey} className="flex gap-1 overflow-x-auto px-1 pb-2">
        {steps.map((s) => {
          const isCurrent = s.number === current;
          const label = `${s.number}. ${s.title || t(`kind.${s.kind}`)} — ${stateText(s)}`;
          return (
            <li key={s.number} className="relative flex shrink-0 flex-col items-center pt-1">
              <Link
                href={{ pathname: href, query: { step: s.number } }}
                scroll={false}
                aria-current={isCurrent ? "step" : undefined}
                aria-label={label}
                title={label}
                className={`flex h-8 w-8 items-center justify-center rounded ${tileLook(s.kind, s.state)} ${
                  isCurrent ? "outline outline-2 outline-offset-2 outline-ink" : "hover:border-primary"
                } [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11`}
              >
                <TileIcon kind={s.kind} state={s.state} />
              </Link>
              {/* указатель под текущим шагом */}
              <span
                aria-hidden="true"
                className={`mt-1 h-0 w-0 border-x-4 border-b-4 border-x-transparent ${isCurrent ? "border-b-ink" : "border-b-transparent"}`}
              />
            </li>
          );
        })}
      </ol>
      <p aria-live="polite" className="flex items-center gap-2 font-mono text-code text-muted">
        {lessonDone ? (
          <>
            <CircleCheck aria-hidden="true" size={16} className="text-success" />
            <span className="text-success">{t("lessonDone")}</span>
            <span aria-hidden="true">·</span>
          </>
        ) : null}
        <span>
          {t("position", { current, total: steps.length })}
          {cur?.title ? ` · ${cur.title}` : ""}
        </span>
      </p>
    </nav>
  );
}

function tileLook(kind: LessonStepItem["kind"], state: StepState | null): string {
  if (kind === "question") {
    if (state === "solved") return "bg-success text-white";
    if (state === "tried") return "border border-danger bg-white text-danger";
    return "border border-line bg-white text-muted";
  }
  return state === "viewed" ? "bg-primary text-white" : "border border-line bg-white";
}

function TileIcon({ kind, state }: { kind: LessonStepItem["kind"]; state: StepState | null }) {
  if (kind === "question" && state === "solved") return <Check aria-hidden="true" size={16} strokeWidth={2} />;
  if (kind === "question") return <span aria-hidden="true" className="font-mono text-code font-medium">?</span>;
  return null;
}
