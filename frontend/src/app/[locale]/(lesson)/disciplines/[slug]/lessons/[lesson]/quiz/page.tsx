import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LessonShell } from "@/components/lesson/LessonShell";
import { QuizRunner } from "@/components/lesson/QuizRunner";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { redirect } from "@/i18n/routing";
import { getSyllabus } from "@/lib/content";
import { getCompletedLessons } from "@/lib/demo";
import { QUIZZES } from "@/lib/demo/lessons";
import { getCurrentUser } from "@/lib/session";

type Params = Promise<{ locale: string; slug: string; lesson: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug, lesson } = await params;
  const course = await getSyllabus(slug, locale);
  const current = course?.lessons.find((l) => l.slug === lesson);
  const t = await getTranslations({ locale, namespace: "quiz" });
  if (!current) return {};
  return { title: `${t("title")} · ${current.title} · QazQuantum`, robots: { index: false } };
}

/**
 * Самопроверка (экран 8): только для вошедших; гость уходит на вход и возвращается сюда.
 * Курс и занятие — из API; вопросы пока демо (эндпоинты попыток — следующий шаг).
 */
export default async function QuizPage({ params }: { params: Params }) {
  const { locale, slug, lesson: lessonSlug } = await params;
  setRequestLocale(locale);
  const course = await getSyllabus(slug, locale);
  const index = course?.lessons.findIndex((l) => l.slug === lessonSlug) ?? -1;
  const lesson = course?.lessons[index];
  const quiz = lesson && slug === "qc101" ? QUIZZES[lesson.number] : undefined;
  if (!course || !lesson || !quiz) notFound();

  const base = `/disciplines/${slug}/lessons`;
  const user = await getCurrentUser();
  if (!user) redirect({ href: { pathname: "/login", query: { next: `${base}/${lesson.slug}/quiz` } }, locale });

  const t = await getTranslations("quiz");
  const nav = await getTranslations("nav");
  const syl = await getTranslations("syllabus");
  const lt = await getTranslations("lesson");
  const completed = await getCompletedLessons(slug);
  const next = course.lessons[index + 1];

  return (
    <LessonShell discipline={course} currentNumber={lesson.number} completed={completed}>
      <header className="flex flex-col gap-4 pt-4">
        <Breadcrumbs
          label={syl("breadcrumbs")}
          items={[
            { href: "/disciplines", label: nav("disciplines") },
            { href: `/disciplines/${slug}`, label: course.code },
            { href: `${base}/${lesson.slug}`, label: lt("lessonN", { number: lesson.number }) },
            { label: t("title") },
          ]}
        />
        <p className="text-label uppercase text-primary">
          {t("title")} · {lt("lessonN", { number: lesson.number })}
        </p>
        <h1 className="text-h3">{lesson.title}</h1>
      </header>
      <QuizRunner
        storageKey={`qq.quiz.${user!.id}.${slug}.${lesson.slug}`}
        questions={quiz}
        nextHref={next ? `${base}/${next.slug}` : null}
        lessonHref={`${base}/${lesson.slug}`}
      />
    </LessonShell>
  );
}
