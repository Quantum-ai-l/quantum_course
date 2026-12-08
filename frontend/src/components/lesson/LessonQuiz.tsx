"use client";

import { ArrowRight, Check, Unlock, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { LinkButton } from "@/components/ui/LinkButton";
import { Notice } from "@/components/ui/Notice";
import { useRouter } from "@/i18n/routing";
import { api, ApiError } from "@/lib/api";
import { useApiErrorText } from "@/lib/use-api-error";
import { QuizView, type ViewAnswer } from "./QuizView";

/** Верный ответ и объяснение — null, пока сервер их не раскрыл (контрольное до сдачи). */
type Reveal = { correct_option_id: string | null; accepted: string[] | null; explanation: string | null };
type Answer = Reveal & { option_id: string | null; text: string | null; is_correct: boolean | null };
type Attempt = {
  id: string;
  finished: boolean;
  score: number | null;
  max_score: number | null;
  is_control: boolean;
  pass_ratio: number;
  passed?: boolean;
  unlocked_module?: { number: number; first_lesson: string | null } | null;
  questions: { id: string; kind: "single" | "text"; prompt: string; options: { id: string; text: string }[]; answer: Answer | null }[];
};

const firstOpen = (a: Attempt) => {
  const i = a.questions.findIndex((q) => !q.answer);
  return i < 0 ? Math.max(0, a.questions.length - 1) : i;
};

/**
 * Тест через API (ТЗ бэкенда, 8): самопроверка занятия и контрольное задание модуля.
 * Попытка на сервере, ответ проверяет сервер. Во время попытки «верно / неверно» не приходит:
 * после ответа — «Ответ принят»; счёт, «Сдано» и разбор — после «Завершить» (разбор только при сдаче).
 * Прерванная попытка продолжается с первого вопроса без ответа; завершённая показывает итог.
 */
export function LessonQuiz({
  quizId,
  locale,
  nextHref,
  lessonHref,
  courseSlug,
  finishedActions,
  confirmUnanswered = false,
}: {
  quizId: string;
  locale: string;
  nextHref: string | null;
  lessonHref: string;
  /** Для ссылки на открывшийся модуль после сдачи контрольного */
  courseSlug: string;
  /** Свои кнопки под итогом вместо «Следующее занятие» */
  finishedActions?: React.ReactNode;
  /** Тест занятия: пропуск вопросов и окно подтверждения при «Завершить» */
  confirmUnanswered?: boolean;
}) {
  const t = useTranslations("quiz");
  const errorText = useApiErrorText();
  const router = useRouter();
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
    const x = q.answer;
    if (!x) return null;
    return {
      chosen: x.option_id ? q.options.findIndex((o) => o.id === x.option_id) : null,
      text: x.text,
      isCorrect: x.is_correct,
      correct: x.correct_option_id ? q.options.findIndex((o) => o.id === x.correct_option_id) : null,
      explanation: x.explanation,
      accepted: x.accepted,
    };
  });

  const onAnswer = (value: number | string) =>
    run(async () => {
      const q = attempt.questions[index]!;
      const body = typeof value === "number" ? { question_id: q.id, option_id: q.options[value]!.id } : { question_id: q.id, text: value };
      const res = await api<Reveal & { is_correct: boolean | null }>(`/quiz-attempts/${attempt.id}/answers?locale=${locale}`, {
        method: "POST",
        body,
      });
      const answer: Answer = {
        option_id: typeof value === "number" ? q.options[value]!.id : null,
        text: typeof value === "string" ? value : null,
        ...res,
      };
      setAttempt({ ...attempt, questions: attempt.questions.map((x, i) => (i === index ? { ...x, answer } : x)) });
    });

  // итог контрольного: сдано / не сдано и открывшийся модуль
  const percent = Math.round(attempt.pass_ratio * 100);
  const passed = attempt.passed ?? (attempt.max_score ? (attempt.score ?? 0) / attempt.max_score >= attempt.pass_ratio - 1e-9 : false);
  const unlocked = attempt.unlocked_module;
  const finishedNote = (
    <div className="flex flex-col gap-4">
      <p className={`inline-flex items-center gap-2 font-medium ${passed ? "text-success" : "text-danger"}`}>
        {passed ? <Check aria-hidden="true" size={18} /> : <X aria-hidden="true" size={18} />}
        {passed ? t("passed") : t("notPassed", { percent })}
      </p>
      {!passed && <p className="text-muted">{t("hiddenUntilPassed")}</p>}
      {unlocked && (
        <div role="status" className="flex flex-col items-start gap-4 border-l-2 border-success bg-surface px-6 py-4">
          <p className="inline-flex items-center gap-2 font-medium text-ink">
            <Unlock aria-hidden="true" size={16} strokeWidth={1.5} /> {t("moduleUnlocked", { number: unlocked.number })}
          </p>
          {unlocked.first_lesson && (
            <LinkButton href={`/disciplines/${courseSlug}/lessons/${unlocked.first_lesson}`}>
              {t("toModule", { number: unlocked.number })} <ArrowRight aria-hidden="true" size={16} strokeWidth={1.5} />
            </LinkButton>
          )}
        </div>
      )}
    </div>
  );

  return (
    <>
      {error !== null && <Notice kind="error">{errorText(error)}</Notice>}
      <QuizView
        questions={attempt.questions.map((q) => ({ prompt: q.prompt, kind: q.kind, options: q.options.map((o) => o.text) }))}
        answers={answers}
        index={index}
        finished={attempt.finished}
        score={attempt.score ?? undefined}
        total={attempt.max_score ?? undefined}
        confirmUnanswered={confirmUnanswered}
        busy={busy}
        onAnswer={(v) => void onAnswer(v)}
        onIndex={setIndex}
        onFinish={() =>
          void run(async () => {
            setAttempt(await api<Attempt>(`/quiz-attempts/${attempt.id}/finish?locale=${locale}`, { method: "POST" }));
            // навигация курса и силлабус берут прогресс с сервера — обновить
            router.refresh();
          })
        }
        onRetry={() => void run(start)}
        nextHref={nextHref}
        lessonHref={lessonHref}
        finishedNote={finishedNote}
        finishedActions={finishedActions}
      />
    </>
  );
}
