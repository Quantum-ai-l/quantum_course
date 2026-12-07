"use client";

import { ArrowDown, ArrowUp, CircleHelp, FileText, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { stepFilled, type Lang, type StepDraft, type StepKind } from "@/lib/admin/lessonDoc";

/**
 * Список шагов занятия в редакторе (ТЗ фронтенда, 5.7): номер, вид значком, название на
 * текущем языке; порядок — перетаскиванием или стрелками; «+ Теория» и «+ Вопрос» добавляют
 * шаг после выбранного.
 */
export function StepList({
  steps,
  selected,
  lang,
  invalid,
  onSelect,
  onMove,
  onAdd,
  onRemove,
  readOnly,
}: {
  steps: StepDraft[];
  selected: string | null;
  lang: Lang;
  /** Ключи шагов с ошибками */
  invalid: Set<string>;
  onSelect: (key: string) => void;
  onMove: (from: number, to: number) => void;
  onAdd: (kind: StepKind) => void;
  onRemove: (key: string) => void;
  /** Курс на проверке (1.7): шаги можно только смотреть */
  readOnly?: boolean;
}) {
  const t = useTranslations("admin.steps");
  const [dragged, setDragged] = useState<number | null>(null);
  const index = steps.findIndex((s) => s.key === selected);
  const iconButton = "flex h-11 w-11 items-center justify-center rounded border border-line hover:border-ink disabled:opacity-30";

  return (
    <nav aria-label={t("title")} className="flex min-w-0 flex-col gap-4">
      <p className="text-label uppercase text-muted">{t("title")}</p>
      {steps.length === 0 && <p className="text-muted">{t("empty")}</p>}
      <ol className="flex flex-col border-t border-line">
        {steps.map((s, i) => {
          const Icon = s.kind === "theory" ? FileText : CircleHelp;
          const title = s.titles[lang] || s.titles.ru || (s.kind === "question" ? s.question?.prompts[lang] || s.question?.prompts.ru : "") || t(s.kind);
          return (
            <li
              key={s.key}
              draggable={!readOnly}
              onDragStart={() => setDragged(i)}
              onDragEnd={() => setDragged(null)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (!readOnly && dragged !== null && dragged !== i) onMove(dragged, i);
                setDragged(null);
              }}
              className={`border-b border-line ${dragged === i ? "opacity-60" : ""}`}
            >
              <button
                type="button"
                aria-current={s.key === selected ? "step" : undefined}
                onClick={() => onSelect(s.key)}
                className={`flex min-h-11 w-full cursor-pointer items-center gap-2 border-l-2 px-2 py-2 text-left ${
                  s.key === selected ? "border-primary bg-surface text-ink" : "border-transparent hover:bg-surface"
                }`}
              >
                <span className="w-6 shrink-0 font-mono text-code text-muted">{i + 1}</span>
                <Icon aria-label={t(s.kind)} size={16} strokeWidth={1.5} className="shrink-0 text-muted" />
                <span className="flex min-w-0 flex-col">
                  <span className={`truncate text-code ${invalid.has(s.key) ? "text-danger" : ""}`}>{title}</span>
                  {!stepFilled(s, lang) && <span className="text-label text-danger">{t("noTranslation")}</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {index >= 0 && !readOnly && (
        <div className="flex gap-2">
          <button type="button" className={iconButton} aria-label={t("up")} title={t("up")} disabled={index === 0} onClick={() => onMove(index, index - 1)}>
            <ArrowUp aria-hidden="true" size={16} />
          </button>
          <button type="button" className={iconButton} aria-label={t("down")} title={t("down")} disabled={index === steps.length - 1} onClick={() => onMove(index, index + 1)}>
            <ArrowDown aria-hidden="true" size={16} />
          </button>
          <button type="button" className={`${iconButton} ml-auto text-danger`} aria-label={t("remove")} title={t("remove")} onClick={() => onRemove(steps[index]!.key)}>
            <Trash2 aria-hidden="true" size={16} strokeWidth={1.5} />
          </button>
        </div>
      )}
      {!readOnly && <div className="flex flex-wrap gap-2">
        {(["theory", "question"] as const).map((k) => (
          <button key={k} type="button" onClick={() => onAdd(k)} className="inline-flex h-11 items-center gap-2 rounded border border-ink px-4 font-medium text-ink hover:bg-surface">
            <Plus aria-hidden="true" size={16} /> {t(k === "theory" ? "addTheory" : "addQuestion")}
          </button>
        ))}
      </div>}
    </nav>
  );
}
