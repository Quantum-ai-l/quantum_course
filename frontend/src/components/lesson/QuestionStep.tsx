"use client";

import { Check, RotateCcw, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useRouter } from "@/i18n/routing";
import { api } from "@/lib/api";
import type { LessonStep, StepAnswerResult } from "@/lib/content";
import { useApiErrorText } from "@/lib/use-api-error";

const LETTERS = ["А", "Б", "В", "Г", "Д", "Е"];

type QuestionStepData = Extract<LessonStep, { kind: "question" }>;
type Shown = StepAnswerResult & { option_id: string | null; text: string | null };

/**
 * Шаг-вопрос (ТЗ фронтенда, 5.2): попыток сколько угодно, объяснение — после каждого ответа.
 * Неверно — выбранный вариант отмечен неверным, верный не показан, «Попробовать ещё раз».
 * Верно — верный вариант отмечен, ответ больше не меняется. Не оценивается.
 */
export function QuestionStep({ step, locale }: { step: QuestionStepData; locale: string }) {
  const t = useTranslations("quiz");
  const ls = useTranslations("lesson.steps");
  const router = useRouter();
  const apiError = useApiErrorText();
  const q = step.question;
  const [shown, setShown] = useState<Shown | null>(step.answer);
  const [solved, setSolved] = useState(step.solved);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // другой шаг — своё состояние
  useEffect(() => {
    setShown(step.answer);
    setSolved(step.solved);
    setDraft("");
    setError(null);
  }, [step.id, step.answer, step.solved]);

  const locked = Boolean(shown) || busy || !step.can_answer;

  const answer = useCallback(
    async (body: { option_id: string } | { text: string }) => {
      if (!q) return;
      setBusy(true);
      setError(null);
      try {
        const r = await api<StepAnswerResult & { solved: boolean }>(`/steps/${step.id}/answers?locale=${locale}`, {
          method: "POST",
          body,
        });
        setShown({ ...r, option_id: "option_id" in body ? body.option_id : null, text: "text" in body ? body.text : null });
        setSolved(r.solved);
        // плашка в полоске и статус занятия — с сервера
        router.refresh();
      } catch (e) {
        setError(apiError(e));
      } finally {
        setBusy(false);
      }
    },
    [q, step.id, locale, router, apiError],
  );

  // клавиши 1–6 выбирают вариант
  useEffect(() => {
    if (!q || q.kind !== "single") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const n = Number(e.key);
      if (!locked && n >= 1 && n <= q.options.length) void answer({ option_id: q.options[n - 1].id });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [q, locked, answer]);

  if (!q) return <p className="text-muted">{ls("noQuestion")}</p>;

  const retry = () => {
    setShown(null);
    setDraft("");
  };

  return (
    <section aria-labelledby="step-question" className="flex flex-col gap-6">
      <p className="flex items-center gap-2 text-label uppercase text-muted">
        {ls("questionLabel")}
        {solved && (
          <span className="inline-flex items-center gap-1 text-success">
            <Check aria-hidden="true" size={16} /> {ls("solved")}
          </span>
        )}
      </p>
      <h2 id="step-question" className="text-h4">
        {q.prompt}
      </h2>

      {q.kind === "text" ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!locked && draft.trim()) void answer({ text: draft.trim() });
          }}
        >
          <label htmlFor="step-text" className="text-label uppercase text-muted">
            {t("answerLabel")}
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id="step-text"
              value={shown ? (shown.text ?? "") : draft}
              onChange={(e) => setDraft(e.target.value)}
              disabled={locked}
              maxLength={100}
              autoComplete="off"
              aria-describedby="step-text-hint"
              className={`h-11 min-w-0 flex-1 rounded border bg-white px-4 font-mono ${
                !shown ? "border-line focus:border-primary" : shown.is_correct ? "border-success" : "border-danger"
              }`}
            />
            {!shown && step.can_answer && (
              <Button type="submit" loading={busy} disabled={!draft.trim()}>
                {t("answerButton")}
              </Button>
            )}
          </div>
          <p id="step-text-hint" className="text-code text-muted">
            {t("textHint")}
          </p>
        </form>
      ) : (
        <div role="radiogroup" aria-labelledby="step-question" aria-busy={busy || undefined} className="flex flex-col gap-2">
          {q.options.map((opt, i) => {
            const isChosen = shown?.option_id === opt.id;
            const isRight = Boolean(shown?.is_correct) && (shown?.correct_option_id ?? shown?.option_id) === opt.id;
            const look = !shown
              ? step.can_answer
                ? "border-line hover:border-primary"
                : "border-line"
              : isRight
                ? "border-success"
                : isChosen
                  ? "border-danger"
                  : "border-line opacity-60";
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={isChosen}
                aria-disabled={locked}
                onClick={() => !locked && void answer({ option_id: opt.id })}
                className={`flex min-h-11 items-center gap-4 rounded border bg-white px-4 py-2 text-left ${look}`}
              >
                <span className="w-6 shrink-0 font-mono text-code text-muted">{LETTERS[i]}</span>
                <span className="flex-1">{opt.text}</span>
                {isRight && (
                  <span className="inline-flex items-center gap-1 text-label uppercase text-success">
                    <Check aria-hidden="true" size={16} /> {t("correct")}
                  </span>
                )}
                {isChosen && !isRight && (
                  <span className="inline-flex items-center gap-1 text-label uppercase text-danger">
                    <X aria-hidden="true" size={16} /> {t("incorrect")}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {!step.can_answer && <p className="border-l-2 border-primary pl-4 text-muted">{ls("answerNeedsEnroll")}</p>}
      {step.can_answer && !shown && q.kind === "single" && <p className="text-code text-muted">{t("keysHint")}</p>}
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}

      {shown && (
        <div role="status" className={`border-l-2 bg-surface px-6 py-4 ${shown.is_correct ? "border-success" : "border-danger"}`}>
          <p className="mb-1 inline-flex items-center gap-2 font-medium text-ink">
            {shown.is_correct ? (
              <Check aria-hidden="true" size={16} className="text-success" />
            ) : (
              <X aria-hidden="true" size={16} className="text-danger" />
            )}
            {shown.is_correct ? t("rightTitle") : t("wrongTitle")}
          </p>
          {shown.is_correct && shown.accepted && shown.accepted.length > 0 && (
            <p className="text-success">{t("acceptedAnswer", { answer: shown.accepted.join(", ") })}</p>
          )}
          {shown.explanation && <p>{shown.explanation}</p>}
        </div>
      )}
      {shown && !shown.is_correct && step.can_answer && (
        <Button variant="secondary" onClick={retry} className="self-start">
          <RotateCcw aria-hidden="true" size={16} strokeWidth={1.5} /> {ls("tryAgain")}
        </Button>
      )}
    </section>
  );
}
