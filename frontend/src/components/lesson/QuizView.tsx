"use client";

import { ArrowRight, Check, Minus, RotateCcw, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { LinkButton } from "@/components/ui/LinkButton";
import { ProgressLine } from "@/components/ui/ProgressLine";

const LETTERS = ["А", "Б", "В", "Г", "Д", "Е"];

/** Вопрос: выбор варианта (single) или короткий ответ (text). */
export type ViewQuestion = { prompt: string; options: string[]; kind?: "single" | "text" };
/**
 * Ответ на вопрос. isCorrect, correct и explanation — null, если сервер их не раскрыл
 * (до сдачи задания, ТЗ бэкенда, 7.4): тогда ответ только «принят», без зелёного и красного;
 * accepted — правильные короткие ответы.
 */
export type ViewAnswer = {
  chosen: number | null;
  text?: string | null;
  isCorrect: boolean | null;
  correct: number | null;
  explanation: string | null;
  accepted?: string[] | null;
} | null;

/**
 * Самопроверка и контрольное задание на экране (ТЗ фронтенда, 5.2 и 5.2а): один вопрос,
 * «Вопрос 3 из 6»; после ответа — «Верно» / «Неверно», верный вариант и объяснение, если
 * сервер их раскрыл; итог с баллом. Выбор мышью и клавишами 1–4; короткий ответ — поле и Enter.
 * Откуда берутся ответы — решает обёртка (сервер для занятия и задания, браузер для
 * теста анализа лабораторной).
 */
export function QuizView({
  questions,
  answers,
  index,
  finished,
  busy = false,
  onAnswer,
  onIndex,
  onFinish,
  onRetry,
  nextHref,
  lessonHref,
  finishedActions,
  finishedNote,
  score: scoreProp,
  total: totalProp,
  confirmUnanswered = false,
}: {
  questions: ViewQuestion[];
  answers: ViewAnswer[];
  index: number;
  finished: boolean;
  busy?: boolean;
  /** номер варианта или текст короткого ответа */
  onAnswer: (value: number | string) => void;
  onIndex: (index: number) => void;
  onFinish: () => void;
  onRetry: () => void;
  nextHref: string | null;
  lessonHref: string;
  finishedActions?: React.ReactNode;
  /** Под итогом: «Сдано» / «Не сдано» и открытый модуль (контрольное задание) */
  finishedNote?: React.ReactNode;
  /** Итоговый счёт с сервера; без него считается по isCorrect */
  score?: number;
  total?: number;
  /** Тест занятия: вопросы можно пропустить, при «Завершить» с пропусками — окно подтверждения */
  confirmUnanswered?: boolean;
}) {
  const t = useTranslations("quiz");
  const q = questions[index];
  const a = answers[index] ?? null;
  const score = scoreProp ?? answers.filter((x) => x?.isCorrect).length;
  const total = totalProp ?? questions.length;
  const unanswered = answers.filter((x) => !x).length;
  const [confirm, setConfirm] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const isText = q?.kind === "text";
  const [draft, setDraft] = useState("");
  useEffect(() => setDraft(""), [index]);

  // Клавиши 1–4 выбирают вариант
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const n = Number(e.key);
      if (!finished && q && !isText && !a && !busy && n >= 1 && n <= q.options.length) onAnswer(n - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [q, a, busy, finished, isText, onAnswer]);

  // Окно подтверждения: фокус на основную кнопку, Escape возвращает к вопросам
  useEffect(() => {
    if (!confirm) return;
    const prev = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>("button")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setConfirm(false);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [confirm]);

  const marks = (
    <ol aria-label={t("summary")} className="flex flex-wrap gap-2">
      {questions.map((_, i) => {
        const x = answers[i];
        const status = !x ? "none" : x.isCorrect === null ? "taken" : x.isCorrect ? "ok" : "bad";
        return (
          <li
            key={i}
            aria-label={t(`mark.${status}`, { number: i + 1 })}
            className={`inline-flex h-11 w-11 items-center justify-center rounded border font-mono text-code ${
              i === index && !finished ? "border-primary text-primary" : "border-line"
            } ${status === "ok" ? "text-success" : status === "bad" ? "text-danger" : status === "taken" ? "text-ink" : "text-muted"}`}
          >
            {status === "ok" ? <Check aria-hidden="true" size={16} /> : status === "bad" ? <X aria-hidden="true" size={16} /> : i + 1}
          </li>
        );
      })}
    </ol>
  );

  if (finished) {
    return (
      <section aria-labelledby="quiz-result" className="flex flex-col gap-6">
        <p className="text-label uppercase text-muted">{t("resultLabel")}</p>
        <h2 id="quiz-result" className="text-h3">
          {t("result", { score, total })}
        </h2>
        {finishedNote}
        {marks}
        <ol className="border-t border-line">
          {questions.map((qq, i) => {
            const x = answers[i];
            const ok = Boolean(x?.isCorrect);
            return (
              <li key={i} className="flex gap-4 border-b border-line py-4">
                {x?.isCorrect === null ? (
                  <Minus aria-label={t("answerAccepted")} size={20} className="shrink-0 text-muted" />
                ) : ok ? (
                  <Check aria-label={t("correct")} size={20} className="shrink-0 text-success" />
                ) : (
                  <X aria-label={t("incorrect")} size={20} className="shrink-0 text-danger" />
                )}
                <span className="flex flex-col gap-1">
                  <span className="text-ink">{qq.prompt}</span>
                  {x?.text && <span className="font-mono text-code text-ink">{x.text}</span>}
                  {x?.accepted && !ok && x.accepted.length > 0 && (
                    <span className="text-code text-success">{t("acceptedAnswer", { answer: x.accepted.join(", ") })}</span>
                  )}
                  {x?.explanation && <span className="text-muted">{x.explanation}</span>}
                </span>
              </li>
            );
          })}
        </ol>
        <div className="flex flex-wrap gap-4">
          <Button variant="secondary" onClick={onRetry} loading={busy}>
            <RotateCcw aria-hidden="true" size={16} strokeWidth={1.5} /> {t("retry")}
          </Button>
          {finishedActions ??
            (nextHref ? (
              <LinkButton href={nextHref}>
                {t("nextLesson")} <ArrowRight aria-hidden="true" size={16} strokeWidth={1.5} />
              </LinkButton>
            ) : (
              <LinkButton href={lessonHref}>{t("backToLesson")}</LinkButton>
            ))}
        </div>
      </section>
    );
  }

  if (!q) return null;

  return (
    <section aria-labelledby="quiz-question" className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <p aria-live="polite" className="font-mono text-code text-muted">
          {t("progress", { current: index + 1, total: questions.length })}
        </p>
        <ProgressLine value={(index + (a ? 1 : 0)) / questions.length} label={t("progressLabel")} />
      </div>
      {marks}

      <h2 id="quiz-question" className="text-h4">
        {q.prompt}
      </h2>

      {isText ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!a && !busy && draft.trim()) onAnswer(draft.trim());
          }}
        >
          <label htmlFor="quiz-text" className="text-label uppercase text-muted">
            {t("answerLabel")}
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              id="quiz-text"
              value={a ? (a.text ?? "") : draft}
              onChange={(e) => setDraft(e.target.value)}
              disabled={Boolean(a)}
              maxLength={100}
              autoComplete="off"
              aria-describedby="quiz-text-hint"
              className={`h-11 min-w-0 flex-1 rounded border bg-white px-4 font-mono ${
                !a ? "border-line focus:border-primary" : a.isCorrect === null ? "border-ink" : a.isCorrect ? "border-success" : "border-danger"
              }`}
            />
            {!a && (
              <Button type="submit" loading={busy} disabled={!draft.trim()}>
                {t("answerButton")}
              </Button>
            )}
          </div>
          <p id="quiz-text-hint" className="text-code text-muted">
            {t("textHint")}
          </p>
        </form>
      ) : (
      <div role="radiogroup" aria-labelledby="quiz-question" aria-busy={busy || undefined} className="flex flex-col gap-2">
        {q.options.map((opt, i) => {
          const isChosen = a?.chosen === i;
          // верный вариант известен — подсвечиваем его; скрыт — только выбранный, по итогу ответа
          const isCorrect = a ? (a.correct !== null ? a.correct === i : isChosen && a.isCorrect === true) : false;
          const look = !a
            ? "border-line hover:border-primary"
            : a.isCorrect === null
              ? isChosen
                ? "border-ink"
                : "border-line opacity-60"
              : isCorrect
              ? "border-success"
              : isChosen
                ? "border-danger"
                : "border-line opacity-60";
          return (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={isChosen}
              aria-disabled={Boolean(a) || busy}
              onClick={() => !a && !busy && onAnswer(i)}
              className={`flex min-h-11 items-center gap-4 rounded border bg-white px-4 py-2 text-left ${look}`}
            >
              <span className="w-6 shrink-0 font-mono text-code text-muted">{LETTERS[i]}</span>
              <span className="flex-1">{opt}</span>
              {a && isCorrect && (
                <span className="inline-flex items-center gap-1 text-label uppercase text-success">
                  <Check aria-hidden="true" size={16} /> {t("correct")}
                </span>
              )}
              {a && isChosen && !isCorrect && a.isCorrect !== null && (
                <span className="inline-flex items-center gap-1 text-label uppercase text-danger">
                  <X aria-hidden="true" size={16} /> {t("incorrect")}
                </span>
              )}
            </button>
          );
        })}
      </div>
      )}
      {!a && !isText && <p className="text-code text-muted">{t("keysHint")}</p>}

      {a && (
        <div
          role="status"
          className={`border-l-2 px-6 py-4 ${a.isCorrect === null ? "border-ink" : a.isCorrect ? "border-success" : "border-danger"} bg-surface`}
        >
          <p className="mb-1 font-medium text-ink">
            {a.isCorrect === null ? t("answerAccepted") : a.isCorrect ? t("rightTitle") : t("wrongTitle")}
          </p>
          {a.accepted && !a.isCorrect && a.accepted.length > 0 && (
            <p className="text-success">{t("acceptedAnswer", { answer: a.accepted.join(", ") })}</p>
          )}
          {a.isCorrect !== null &&
            (a.explanation ? <p>{a.explanation}</p> : a.explanation === null && <p className="text-muted">{t("hiddenUntilPassed")}</p>)}
        </div>
      )}

      <div className="flex flex-wrap gap-4">
        {/* «Назад» видна всегда, чтобы основная кнопка не прыгала между вопросами */}
        <Button variant="secondary" disabled={index === 0} onClick={() => onIndex(index - 1)}>
          {t("back")}
        </Button>
        <Button
          onClick={() => {
            if (index + 1 < questions.length) onIndex(index + 1);
            else if (confirmUnanswered && unanswered > 0) setConfirm(true);
            else onFinish();
          }}
          disabled={!a && !confirmUnanswered}
          loading={busy && Boolean(a)}
        >
          {index + 1 < questions.length ? t("next") : t("finish")}
        </Button>
      </div>

      {confirm && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-ink/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && setConfirm(false)}>
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="quiz-confirm"
            className="flex w-full max-w-lesson flex-col gap-6 rounded border border-line bg-white p-6"
          >
            <p id="quiz-confirm">{t("unanswered", { count: unanswered })}</p>
            <div className="flex flex-wrap gap-4">
              <Button
                onClick={() => {
                  setConfirm(false);
                  onIndex(Math.max(0, answers.findIndex((x) => !x)));
                }}
              >
                {t("backToQuestions")}
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setConfirm(false);
                  onFinish();
                }}
              >
                {t("finishAnyway")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
