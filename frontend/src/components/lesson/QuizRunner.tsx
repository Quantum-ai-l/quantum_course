"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { QuizQuestion } from "@/lib/demo";
import { QuizView, type ViewAnswer } from "./QuizView";

type State = { index: number; answers: (number | null)[]; finished: boolean };

/**
 * Тест с проверкой в браузере — тест анализа лабораторной, пока у лабораторных нет API
 * (этап 3). Попытка хранится в localStorage и продолжается с того же вопроса.
 * Самопроверка занятия проверяется на сервере — см. LessonQuiz.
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
  /** Вызывается при завершении и при открытии уже завершённой попытки */
  onFinish?: (score: number, total: number) => void;
  /** Свои кнопки под итогом вместо «Следующее занятие» */
  finishedActions?: React.ReactNode;
}) {
  const empty: State = useMemo(() => ({ index: 0, answers: questions.map(() => null), finished: false }), [questions]);
  const [state, setState] = useState<State>(empty);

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

  const answers: ViewAnswer[] = state.answers.map((chosen, i) =>
    chosen === null || chosen === undefined
      ? null
      : { chosen, isCorrect: chosen === questions[i]!.correct, correct: questions[i]!.correct, explanation: questions[i]!.explanation },
  );
  const score = answers.filter((a) => a?.isCorrect).length;

  useEffect(() => {
    if (state.finished) onFinish?.(score, questions.length);
  }, [state.finished, score, questions.length, onFinish]);

  const onAnswer = useCallback(
    (option: number | string) => {
      if (typeof option !== "number") return; // у теста анализа только выбор варианта
      const next = [...state.answers];
      next[state.index] = option;
      save({ ...state, answers: next });
    },
    [state, save],
  );

  return (
    <QuizView
      questions={questions}
      answers={answers}
      index={state.index}
      finished={state.finished}
      onAnswer={onAnswer}
      onIndex={(index) => save({ ...state, index })}
      onFinish={() => save({ ...state, finished: true })}
      onRetry={() => save(empty)}
      nextHref={nextHref}
      lessonHref={lessonHref}
      finishedActions={finishedActions}
    />
  );
}
