"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Texts } from "@/lib/admin/courseApi";
import { Area, Field, type Lang } from "./ui";

const LETTERS = ["А", "Б", "В", "Г", "Д", "Е"];
const EMPTY: Texts = { kk: "", ru: "", en: "" };

/**
 * Вопрос теста (quiz_questions + переводы): набор вариантов и верный ответ общие для всех
 * языков, тексты — по языкам. id есть у сохранённых вопросов: сервер по нему сохраняет
 * историю ответов (ТЗ БД, 4.4). Короткий ответ (kind = text) — без вариантов, со списком
 * допустимых ответов; у ответа можно указать язык или «любой» (locale = null).
 */
export type QuizDraftQuestion = {
  id: string | null;
  kind?: "single" | "text";
  prompts: Texts;
  explanations: Texts;
  options: { id: string | null; texts: Texts }[];
  correct: number;
  accepted?: { text: string; locale: Lang | null }[];
};

export const newQuestion = (): QuizDraftQuestion => ({
  id: null,
  kind: "single",
  prompts: { ...EMPTY },
  explanations: { ...EMPTY },
  options: [0, 1, 2, 3].map(() => ({ id: null, texts: { ...EMPTY } })),
  correct: 0,
  accepted: [],
});

const isText = (q: QuizDraftQuestion) => q.kind === "text";

/** Языки, на которых у теста не хватает текста — для отметки «нет перевода» у вкладки. */
export const quizMissing = (questions: QuizDraftQuestion[]): Lang[] =>
  questions.length === 0
    ? []
    : (["kk", "ru", "en"] as const).filter((l) => questions.some((q) => !q.prompts[l].trim() || q.options.some((o) => !o.texts[l].trim())));

/** Обязательны русские тексты: вопрос, объяснение, каждый вариант; у короткого ответа —
 * хотя бы один допустимый ответ (как проверяет сервер). */
export const quizInvalid = (questions: QuizDraftQuestion[]) =>
  questions.some(
    (q) =>
      !q.prompts.ru.trim() ||
      !q.explanations.ru.trim() ||
      (isText(q) ? !(q.accepted ?? []).some((a) => a.text.trim()) : q.options.some((o) => !o.texts.ru.trim())),
  );

/**
 * Редактор теста (ТЗ фронтенда, 5.7): вопросы, варианты, верный ответ, объяснение.
 * Добавление и удаление вопросов и вариантов меняет тест на всех языках сразу.
 */
export function QuizEditor({
  questions,
  lang,
  onChange,
  showErrors = false,
  single = false,
}: {
  questions: QuizDraftQuestion[];
  lang: Lang;
  onChange: (q: QuizDraftQuestion[]) => void;
  showErrors?: boolean;
  /** Один вопрос шага: без номера, перестановки, удаления и добавления */
  single?: boolean;
}) {
  const t = useTranslations("admin.quiz");
  const set = (i: number, patch: Partial<QuizDraftQuestion>) => onChange(questions.map((q, k) => (k === i ? { ...q, ...patch } : q)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= questions.length) return;
    const next = [...questions];
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
  };
  const required = (v: string) => (showErrors && lang === "ru" && !v.trim() ? t("required") : undefined);

  return (
    <div className="flex flex-col gap-6">
      {questions.length === 0 && <p className="text-muted">{t("empty")}</p>}
      {lang !== "ru" && questions.length > 0 && <p className="text-code text-muted">{t("translationHint")}</p>}
      {questions.map((q, i) => (
        <fieldset key={q.id ?? `new-${i}`} className="flex flex-col gap-4 rounded border border-line p-6">
          <legend className="px-2 font-mono text-label uppercase text-muted">{single ? t("prompt") : t("question", { n: i + 1 })}</legend>
          <label className="flex flex-col gap-2 self-start">
            <span className="text-label uppercase text-muted">{t("kind")}</span>
            <select
              value={q.kind ?? "single"}
              onChange={(e) => {
                const kind = e.target.value as "single" | "text";
                set(i, kind === "text" ? { kind, options: [], accepted: q.accepted?.length ? q.accepted : [{ text: "", locale: null }] } : { kind, options: q.options.length ? q.options : newQuestion().options, correct: 0 });
              }}
              className="h-11 rounded border border-line bg-white px-4 focus:border-primary"
            >
              <option value="single">{t("kindSingle")}</option>
              <option value="text">{t("kindText")}</option>
            </select>
          </label>
          <Area
            label={t("prompt")}
            value={q.prompts[lang]}
            onChange={(v) => set(i, { prompts: { ...q.prompts, [lang]: v } })}
            rows={2}
            placeholder={lang !== "ru" ? q.prompts.ru : undefined}
            error={required(q.prompts.ru)}
          />
          {isText(q) ? (
            <AcceptedAnswers
              value={q.accepted ?? []}
              onChange={(accepted) => set(i, { accepted })}
              error={showErrors && !(q.accepted ?? []).some((a) => a.text.trim()) ? t("acceptedRequired") : undefined}
            />
          ) : (
          <div className="flex flex-col gap-2">
            <p className="text-label uppercase text-muted">{t("options")}</p>
            {q.options.map((opt, k) => (
              <div key={opt.id ?? `new-${k}`} className="flex items-center gap-2">
                <label className="flex items-center gap-2" title={t("correct")}>
                  <input type="radio" name={`correct-${i}`} checked={q.correct === k} onChange={() => set(i, { correct: k })} className="h-4 w-4 accent-success" />
                  <span className="sr-only">{t("markCorrect", { letter: LETTERS[k] ?? k + 1 })}</span>
                </label>
                <span className="w-6 font-mono text-code text-muted">{LETTERS[k]}</span>
                <input
                  value={opt.texts[lang]}
                  placeholder={lang !== "ru" ? opt.texts.ru : undefined}
                  aria-label={t("optionLabel", { letter: LETTERS[k] ?? k + 1 })}
                  aria-invalid={Boolean(required(opt.texts.ru)) || undefined}
                  onChange={(e) => set(i, { options: q.options.map((o, m) => (m === k ? { ...o, texts: { ...o.texts, [lang]: e.target.value } } : o)) })}
                  className={`h-11 flex-1 rounded border px-4 ${required(opt.texts.ru) ? "border-danger" : q.correct === k ? "border-success" : "border-line"} focus:border-primary`}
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
              <button
                type="button"
                onClick={() => set(i, { options: [...q.options, { id: null, texts: { ...EMPTY } }] })}
                className="inline-flex h-11 items-center gap-2 self-start text-code text-primary"
              >
                <Plus aria-hidden="true" size={14} /> {t("addOption")}
              </button>
            )}
          </div>
          )}
          <Field
            label={t("explanation")}
            value={q.explanations[lang]}
            onChange={(v) => set(i, { explanations: { ...q.explanations, [lang]: v } })}
            placeholder={lang !== "ru" ? q.explanations.ru : undefined}
            error={required(q.explanations.ru)}
          />
          {!single && (
          <div className="flex gap-2 border-t border-line pt-4">
            <button type="button" aria-label={t("up", { n: i + 1 })} onClick={() => move(i, -1)} className="flex h-11 w-11 items-center justify-center rounded border border-line hover:border-ink"><ArrowUp aria-hidden="true" size={16} /></button>
            <button type="button" aria-label={t("down", { n: i + 1 })} onClick={() => move(i, 1)} className="flex h-11 w-11 items-center justify-center rounded border border-line hover:border-ink"><ArrowDown aria-hidden="true" size={16} /></button>
            <button type="button" onClick={() => onChange(questions.filter((_, k) => k !== i))} className="ml-auto inline-flex h-11 items-center gap-2 rounded border border-line px-4 text-danger hover:border-danger">
              <Trash2 aria-hidden="true" size={16} strokeWidth={1.5} /> {t("remove")}
            </button>
          </div>
          )}
        </fieldset>
      ))}
      {!single && (
      <button
        type="button"
        onClick={() => onChange([...questions, newQuestion()])}
        className="inline-flex h-11 items-center gap-2 self-start rounded border border-ink px-6 font-medium text-ink hover:bg-surface"
      >
        <Plus aria-hidden="true" size={16} /> {t("add")}
      </button>
      )}
    </div>
  );
}

/** Допустимые короткие ответы: текст и язык (или «любой»). Общие для всех вкладок языков. */
function AcceptedAnswers({
  value,
  onChange,
  error,
}: {
  value: { text: string; locale: Lang | null }[];
  onChange: (v: { text: string; locale: Lang | null }[]) => void;
  error?: string;
}) {
  const t = useTranslations("admin.quiz");
  const langs = useTranslations("languages");
  const set = (k: number, patch: Partial<{ text: string; locale: Lang | null }>) => onChange(value.map((a, m) => (m === k ? { ...a, ...patch } : a)));
  return (
    <div className="flex flex-col gap-2">
      <p className="text-label uppercase text-muted">{t("accepted")}</p>
      <p className="text-code text-muted">{t("acceptedHint")}</p>
      {value.map((a, k) => (
        <div key={k} className="flex items-center gap-2">
          <input
            value={a.text}
            maxLength={100}
            aria-label={t("acceptedLabel", { n: k + 1 })}
            aria-invalid={Boolean(error) || undefined}
            onChange={(e) => set(k, { text: e.target.value })}
            className={`h-11 min-w-0 flex-1 rounded border px-4 font-mono ${error ? "border-danger" : "border-line"} focus:border-primary`}
          />
          <select
            value={a.locale ?? ""}
            aria-label={t("acceptedLocale", { n: k + 1 })}
            onChange={(e) => set(k, { locale: (e.target.value || null) as Lang | null })}
            className="h-11 rounded border border-line bg-white px-2 focus:border-primary"
          >
            <option value="">{t("anyLocale")}</option>
            {(["kk", "ru", "en"] as const).map((l) => (
              <option key={l} value={l}>
                {langs(l)}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label={t("removeAccepted", { n: k + 1 })}
            onClick={() => onChange(value.filter((_, m) => m !== k))}
            className="flex h-11 w-11 items-center justify-center text-muted hover:text-danger"
          >
            <Trash2 aria-hidden="true" size={16} strokeWidth={1.5} />
          </button>
        </div>
      ))}
      {error && <p className="text-code text-danger">{error}</p>}
      {value.length < 20 && (
        <button type="button" onClick={() => onChange([...value, { text: "", locale: null }])} className="inline-flex h-11 items-center gap-2 self-start text-code text-primary">
          <Plus aria-hidden="true" size={14} /> {t("addAccepted")}
        </button>
      )}
    </div>
  );
}

/** Демо-вопросы (один язык) → вопросы редактора: для лабораторной, пока у неё нет API. */
export function fromDemoQuiz(questions: { prompt: string; options: string[]; correct: number; explanation: string }[]): QuizDraftQuestion[] {
  return questions.map((q) => ({
    id: null,
    prompts: { ...EMPTY, ru: q.prompt },
    explanations: { ...EMPTY, ru: q.explanation },
    options: q.options.map((o) => ({ id: null, texts: { ...EMPTY, ru: o } })),
    correct: q.correct,
  }));
}
