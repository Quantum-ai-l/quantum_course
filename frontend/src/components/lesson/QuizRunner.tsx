"use client";

import { ArrowRight, Check, RotateCcw, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { LinkButton } from "@/components/ui/LinkButton";
import { ProgressLine } from "@/components/ui/ProgressLine";
import type { QuizQuestion } from "@/lib/demo";

const LETTERS = ["А", "Б", "В", "Г", "Д", "Е"];

type State = { index: number; answers: (number | null)[]; finished: boolean };

/**
 * Самопроверка (ТЗ фронтенда, 5.2): один вопрос на экране, «Вопрос 3 из 6»;
 * ответ сразу проверяется и не меняется, показывается объяснение; итог с баллом.
 * Выбор мышью и клавишами 1–4. Прерванная попытка продолжается с того же вопроса.
 *
 * Пока проверка идёт в браузере по демо-данным; с API ответ будет уходить на сервер,
 * и верный вариант придёт только в его ответе.
 */
export function QuizRunner({
  storageKey,
  questions,
  nextHref,
  lessonHref,
  onFinish,
  finishedActions,
}: {
  storageKey: string;
  questions: QuizQuestion[];
  nextHref: string | null;
  lessonHref: string;
  /** Вызывается при завершении и при открытии уже завершённой попытки (тест анализа лабораторной) */
  onFinish?: (score: number, total: number) => void;
  /** Свои кнопки под итогом вместо «Следующее занятие» */
  finishedActions?: React.ReactNode;
}) {
  const t = useTranslations("quiz");
  const empty: State = { index: 0, answers: questions.map(() => null), finished: false };
  const [state, setState] = useState<State>(empty);

  // Продолжение прерванной попытки
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null") as State | null;
      if (saved && saved.answers.length === questions.length) setState(saved);
    } catch {
      // нет доступа к хранилищу — начинаем заново
    }
  }, [storageKey, questions.length]);

  const save = useCallback(
    (next: State) => {
      setState(next);
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // попытка просто не сохранится между заходами
      }
    },
    [storageKey],
  );

  const q = questions[state.index]!;
  const chosen = state.answers[state.index];
  const answered = chosen !== null && chosen !== undefined;
  const score = state.answers.filter((a, i) => a === questions[i]!.correct).length;

  const answer = useCallback(
    (option: number) => {
      if (answered || state.finished) return;
      const answers = [...state.answers];
      answers[state.index] = option;
      save({ ...state, answers });
    },
    [answered, state, save],
  );

  // Сообщить наверх о результате завершённой попытки (в том числе восстановленной)
  useEffect(() => {
    if (state.finished) onFinish?.(score, questions.length);
  }, [state.finished, score, questions.length, onFinish]);

  const goNext = () => {
    if (state.index + 1 < questions.length) save({ ...state, index: state.index + 1 });
    else save({ ...state, finished: true });
  };

  // Клавиши 1–4 выбирают вариант
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const n = Number(e.key);
      if (n >= 1 && n <= q.options.length) answer(n - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [q, answer]);

  const marks = (
    <ol aria-label={t("summary")} className="flex flex-wrap gap-2">
      {questions.map((qq, i) => {
        const a = state.answers[i];
        const status = a === null || a === undefined ? "none" : a === qq.correct ? "ok" : "bad";
        return (
          <li
            key={i}
            aria-label={t(`mark.${status}`, { number: i + 1 })}
            className={`inline-flex h-11 w-11 items-center justify-center rounded border font-mono text-code ${
              i === state.index && !state.finished ? "border-primary text-primary" : "border-line"
            } ${status === "ok" ? "text-success" : status === "bad" ? "text-danger" : "text-muted"}`}
          >
            {status === "ok" ? <Check aria-hidden="true" size={16} /> : status === "bad" ? <X aria-hidden="true" size={16} /> : i + 1}
          </li>
        );
      })}
    </ol>
  );

  if (state.finished) {
    return (
      <section aria-labelledby="quiz-result" className="flex flex-col gap-6">
        <p className="text-label uppercase text-muted">{t("resultLabel")}</p>
        <h2 id="quiz-result" className="text-h3">
          {t("result", { score, total: questions.length })}
        </h2>
        {marks}
        <ol className="border-t border-line">
          {questions.map((qq, i) => {
            const ok = state.answers[i] === qq.correct;
            return (
              <li key={i} className="flex gap-4 border-b border-line py-4">
                {ok ? (
                  <Check aria-label={t("correct")} size={20} className="shrink-0 text-success" />
                ) : (
                  <X aria-label={t("incorrect")} size={20} className="shrink-0 text-danger" />
                )}
                <span className="flex flex-col gap-1">
                  <span className="text-ink">{qq.prompt}</span>
                  <span className="text-muted">{qq.explanation}</span>
                </span>
              </li>
            );
          })}
        </ol>
        <div className="flex flex-wrap gap-4">
          <Button variant="secondary" onClick={() => save(empty)}>
            <RotateCcw aria-hidden="true" size={16} strokeWidth={1.5} /> {t("retry")}
          </Button>
          {finishedActions ?? (nextHref ? (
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

  return (
    <section aria-labelledby="quiz-question" className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <p aria-live="polite" className="font-mono text-code text-muted">
          {t("progress", { current: state.index + 1, total: questions.length })}
        </p>
        <ProgressLine value={(state.index + (answered ? 1 : 0)) / questions.length} label={t("progressLabel")} />
      </div>
      {marks}

      <h2 id="quiz-question" className="text-h4">
        {q.prompt}
      </h2>

      <div role="radiogroup" aria-labelledby="quiz-question" className="flex flex-col gap-2">
        {q.options.map((opt, i) => {
          const isChosen = chosen === i;
          const isCorrect = i === q.correct;
          const look = !answered
            ? "border-line hover:border-primary"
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
              aria-disabled={answered}
              onClick={() => answer(i)}
              className={`flex min-h-11 items-center gap-4 rounded border bg-white px-4 py-2 text-left ${look}`}
            >
              <span className="w-6 shrink-0 font-mono text-code text-muted">{LETTERS[i]}</span>
              <span className="flex-1">{opt}</span>
              {answered && isCorrect && (
                <span className="inline-flex items-center gap-1 text-label uppercase text-success">
                  <Check aria-hidden="true" size={16} /> {t("correct")}
                </span>
              )}
              {answered && isChosen && !isCorrect && (
                <span className="inline-flex items-center gap-1 text-label uppercase text-danger">
                  <X aria-hidden="true" size={16} /> {t("incorrect")}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {!answered && <p className="text-code text-muted">{t("keysHint")}</p>}

      {answered && (
        <div role="status" className={`border-l-2 px-6 py-4 ${chosen === q.correct ? "border-success" : "border-danger"} bg-surface`}>
          <p className="mb-1 font-medium text-ink">{chosen === q.correct ? t("rightTitle") : t("wrongTitle")}</p>
          <p>{q.explanation}</p>
        </div>
      )}

      <div className="flex flex-wrap gap-4">
        {/* «Назад» видна всегда, чтобы основная кнопка не прыгала между вопросами */}
        <Button variant="secondary" disabled={state.index === 0} onClick={() => save({ ...state, index: state.index - 1 })}>
          {t("back")}
        </Button>
        <Button onClick={goNext} disabled={!answered}>
          {state.index + 1 < questions.length ? t("next") : t("finish")}
        </Button>
      </div>
    </section>
  );
}
