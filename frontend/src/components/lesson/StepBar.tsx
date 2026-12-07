"use client";

import { Check, CircleCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { Link } from "@/i18n/routing";
import type { LessonStepItem, StepState } from "@/lib/content";

/**
 * Полоска шагов занятия (ТЗ фронтенда, 5.1): тонкая линия, на ней по отметке на шаг —
 * галочка (открыт или решён), «?» (вопрос) или номер; под отметкой номер шага, текущий
 * подчёркнут чертой 2 px. Состояние — значком и цветом. Стрелки ← → двигают фокус,
 * Enter открывает шаг. Переход — без перезагрузки, адрес `?step=N`.
 * Гостю и незаписанному state приходит null — отметки без состояний.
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
      <ol ref={listRef} onKeyDown={onKey} className="flex overflow-x-auto pb-1">
        {steps.map((s, i) => {
          const isCurrent = s.number === current;
          const label = `${s.number}. ${s.title || t(`kind.${s.kind}`)} — ${stateText(s)}`;
          return (
            <li key={s.number} className="relative min-w-12 max-w-24 flex-1">
              {/* отрезок линии до следующего шага */}
              {i < steps.length - 1 && <span aria-hidden="true" className="absolute left-1/2 top-4 h-px w-full bg-line" />}
              <Link
                href={{ pathname: href, query: { step: s.number } }}
                scroll={false}
                aria-current={isCurrent ? "step" : undefined}
                aria-label={label}
                title={label}
                className="group relative flex flex-col items-center gap-1 rounded pt-1"
              >
                <span className={`flex h-6 w-8 items-center justify-center bg-white font-mono text-code font-medium ${markLook(s.kind, s.state, isCurrent)}`}>
                  <Mark kind={s.kind} state={s.state} number={s.number} />
                </span>
                <span className={`font-mono text-label ${isCurrent ? "font-medium text-ink" : "text-muted group-hover:text-primary"}`}>
                  {String(s.number).padStart(2, "0")}
                </span>
                <span aria-hidden="true" className={`h-0.5 w-6 ${isCurrent ? "bg-primary" : "bg-transparent group-hover:bg-line"}`} />
              </Link>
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

function markLook(kind: LessonStepItem["kind"], state: StepState | null, isCurrent: boolean): string {
  if (kind === "question") {
    if (state === "solved") return "text-success";
    if (state === "tried") return "text-danger";
  } else if (state === "viewed") {
    return "text-primary";
  }
  return isCurrent ? "text-ink" : "text-muted";
}

function Mark({ kind, state, number }: { kind: LessonStepItem["kind"]; state: StepState | null; number: number }) {
  const done = kind === "question" ? state === "solved" : state === "viewed";
  if (done) return <Check aria-hidden="true" size={16} strokeWidth={2} />;
  return <span aria-hidden="true">{kind === "question" ? "?" : number}</span>;
}
