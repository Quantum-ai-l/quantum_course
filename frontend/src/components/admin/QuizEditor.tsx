"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type { QuizQuestion } from "@/lib/demo";
import { Area, Field } from "./ui";

const LETTERS = ["А", "Б", "В", "Г", "Д", "Е"];

/** Редактор теста (ТЗ фронтенда, 5.7): вопросы, варианты, верный ответ, объяснение. */
export function QuizEditor({ questions, onChange }: { questions: QuizQuestion[]; onChange: (q: QuizQuestion[]) => void }) {
  const t = useTranslations("admin.quiz");
  const set = (i: number, patch: Partial<QuizQuestion>) => onChange(questions.map((q, k) => (k === i ? { ...q, ...patch } : q)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= questions.length) return;
    const next = [...questions];
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-6">
      {questions.length === 0 && <p className="text-muted">{t("empty")}</p>}
      {questions.map((q, i) => (
        <fieldset key={i} className="flex flex-col gap-4 rounded border border-line p-6">
          <legend className="px-2 font-mono text-label uppercase text-muted">{t("question", { n: i + 1 })}</legend>
          <Area label={t("prompt")} value={q.prompt} onChange={(v) => set(i, { prompt: v })} rows={2} error={!q.prompt.trim() ? t("required") : undefined} />
          <div className="flex flex-col gap-2">
            <p className="text-label uppercase text-muted">{t("options")}</p>
            {q.options.map((opt, k) => (
              <div key={k} className="flex items-center gap-2">
                <label className="flex items-center gap-2" title={t("correct")}>
                  <input type="radio" name={`correct-${i}`} checked={q.correct === k} onChange={() => set(i, { correct: k })} className="h-4 w-4 accent-success" />
                  <span className="sr-only">{t("markCorrect", { letter: LETTERS[k] ?? k + 1 })}</span>
                </label>
                <span className="w-6 font-mono text-code text-muted">{LETTERS[k]}</span>
                <input
                  value={opt}
                  aria-label={t("optionLabel", { letter: LETTERS[k] ?? k + 1 })}
                  onChange={(e) => set(i, { options: q.options.map((o, m) => (m === k ? e.target.value : o)) })}
                  className={`h-11 flex-1 rounded border px-4 ${q.correct === k ? "border-success" : "border-line"} focus:border-primary`}
                />
                <button
                  type="button"
                  disabled={q.options.length <= 2}
                  aria-label={t("removeOption", { letter: LETTERS[k] ?? k + 1 })}
                  onClick={() => set(i, { options: q.options.filter((_, m) => m !== k), correct: q.correct === k ? 0 : q.correct > k ? q.correct - 1 : q.correct })}
                  className="flex h-11 w-11 items-center justify-center text-muted hover:text-danger disabled:opacity-30"
                >
                  <Trash2 aria-hidden="true" size={16} strokeWidth={1.5} />
                </button>
              </div>
            ))}
            {q.options.length < 6 && (
              <button type="button" onClick={() => set(i, { options: [...q.options, ""] })} className="inline-flex h-11 items-center gap-2 self-start text-code text-primary">
                <Plus aria-hidden="true" size={14} /> {t("addOption")}
              </button>
            )}
          </div>
          <Field label={t("explanation")} value={q.explanation} onChange={(v) => set(i, { explanation: v })} />
          <div className="flex gap-2 border-t border-line pt-4">
            <button type="button" aria-label={t("up", { n: i + 1 })} onClick={() => move(i, -1)} className="flex h-11 w-11 items-center justify-center rounded border border-line hover:border-ink"><ArrowUp aria-hidden="true" size={16} /></button>
            <button type="button" aria-label={t("down", { n: i + 1 })} onClick={() => move(i, 1)} className="flex h-11 w-11 items-center justify-center rounded border border-line hover:border-ink"><ArrowDown aria-hidden="true" size={16} /></button>
            <button type="button" onClick={() => onChange(questions.filter((_, k) => k !== i))} className="ml-auto inline-flex h-11 items-center gap-2 rounded border border-line px-4 text-danger hover:border-danger">
              <Trash2 aria-hidden="true" size={16} strokeWidth={1.5} /> {t("remove")}
            </button>
          </div>
        </fieldset>
      ))}
      <button
        type="button"
        onClick={() => onChange([...questions, { prompt: "", options: ["", "", "", ""], correct: 0, explanation: "" }])}
        className="inline-flex h-11 items-center gap-2 self-start rounded border border-ink px-6 font-medium text-ink hover:bg-surface"
      >
        <Plus aria-hidden="true" size={16} /> {t("add")}
      </button>
    </div>
  );
}
