"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Notice } from "@/components/ui/Notice";
import { api, ApiError } from "@/lib/api";
import { useApiErrorText } from "@/lib/use-api-error";
import { QuizView, type ViewAnswer } from "./QuizView";

type Answer = { option_id: string; is_correct: boolean; correct_option_id: string | null; explanation: string };
type Attempt = {
  id: string;
  finished: boolean;
  score: number | null;
  max_score: number | null;
  questions: { id: string; prompt: string; options: { id: string; text: string }[]; answer: Answer | null }[];
};

const firstOpen = (a: Attempt) => {
  const i = a.questions.findIndex((q) => !q.answer);
  return i < 0 ? Math.max(0, a.questions.length - 1) : i;
};

/**
 * Самопроверка занятия через API (ТЗ бэкенда, 8): попытка на сервере, ответ сразу
 * проверяется сервером — верный вариант и объяснение приходят только в ответе.
 * Прерванная попытка продолжается с первого вопроса без ответа; завершённая показывает итог.
 */
export function LessonQuiz({
  quizId,
  locale,
  nextHref,
  lessonHref,
}: {
  quizId: string;
  locale: string;
  nextHref: string | null;
  lessonHref: string;
}) {
  const t = useTranslations("quiz");
  const errorText = useApiErrorText();
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const start = useCallback(async () => {
    const a = await api<Attempt>(`/quizzes/${quizId}/attempts?locale=${locale}`, { method: "POST" });
    setAttempt(a);
    setIndex(firstOpen(a));
  }, [quizId, locale]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const a = await api<Attempt>(`/quizzes/${quizId}/attempts/latest?locale=${locale}`);
        if (cancelled) return;
        setAttempt(a);
        setIndex(firstOpen(a));
      } catch (e) {
        if (cancelled) return;
        if (e instanceof ApiError && e.status === 404) {
          start().catch((err: unknown) => !cancelled && setError(err));
        } else setError(e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [quizId, locale, start]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  if (!attempt) {
    return error ? <Notice kind="error">{errorText(error)}</Notice> : <p className="text-muted">{t("loading")}</p>;
  }

  const answers: ViewAnswer[] = attempt.questions.map((q) => {
    if (!q.answer) return null;
    const chosen = q.options.findIndex((o) => o.id === q.answer!.option_id);
    const correct = q.options.findIndex((o) => o.id === q.answer!.correct_option_id);
    return { chosen, correct, explanation: q.answer.explanation };
  });

  const onAnswer = (option: number) =>
    run(async () => {
      const q = attempt.questions[index]!;
      const res = await api<Omit<Answer, "option_id">>(`/quiz-attempts/${attempt.id}/answers?locale=${locale}`, {
        method: "POST",
        body: { question_id: q.id, option_id: q.options[option]!.id },
      });
      setAttempt({
        ...attempt,
        questions: attempt.questions.map((x, i) => (i === index ? { ...x, answer: { option_id: q.options[option]!.id, ...res } } : x)),
      });
    });

  return (
    <>
      {error !== null && <Notice kind="error">{errorText(error)}</Notice>}
      <QuizView
        questions={attempt.questions.map((q) => ({ prompt: q.prompt, options: q.options.map((o) => o.text) }))}
        answers={answers}
        index={index}
        finished={attempt.finished}
        busy={busy}
        onAnswer={(o) => void onAnswer(o)}
        onIndex={setIndex}
        onFinish={() =>
          void run(async () => {
            setAttempt(await api<Attempt>(`/quiz-attempts/${attempt.id}/finish?locale=${locale}`, { method: "POST" }));
          })
        }
        onRetry={() => void run(start)}
        nextHref={nextHref}
        lessonHref={lessonHref}
      />
    </>
  );
}
