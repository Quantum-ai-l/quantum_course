import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LessonShell } from "@/components/lesson/LessonShell";
import { QuizRunner } from "@/components/lesson/QuizRunner";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { redirect } from "@/i18n/routing";
import { getCompletedLessons, getLesson, tr } from "@/lib/demo";
import { getCurrentUser } from "@/lib/session";

type Params = Promise<{ locale: string; slug: string; lesson: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug, lesson } = await params;
  const data = await getLesson(slug, lesson);
  const t = await getTranslations({ locale, namespace: "quiz" });
  if (!data) return {};
  return { title: `${t("title")} · ${tr(data.lesson.title, locale)} · QazQuantum`, robots: { index: false } };
}

/** Самопроверка (экран 8): только для вошедших; гость уходит на вход и возвращается сюда. */
export default async function QuizPage({ params }: { params: Params }) {
  const { locale, slug, lesson: lessonSlug } = await params;
  setRequestLocale(locale);
  const data = await getLesson(slug, lessonSlug);
  if (!data?.quiz) notFound();

  const { discipline, lesson, next, quiz } = data;
  const base = `/disciplines/${discipline.slug}/lessons`;
  const user = await getCurrentUser();
  if (!user) redirect({ href: { pathname: "/login", query: { next: `${base}/${lesson.slug}/quiz` } }, locale });

  const t = await getTranslations("quiz");
  const nav = await getTranslations("nav");
  const syl = await getTranslations("syllabus");
  const lt = await getTranslations("lesson");
  const completed = await getCompletedLessons(discipline.slug);

  return (
    <LessonShell discipline={discipline} locale={locale} currentNumber={lesson.number} completed={completed}>
      <header className="flex flex-col gap-4 pt-4">
        <Breadcrumbs
          label={syl("breadcrumbs")}
          items={[
            { href: "/disciplines", label: nav("disciplines") },
            { href: `/disciplines/${discipline.slug}`, label: discipline.code },
            { href: `${base}/${lesson.slug}`, label: lt("lessonN", { number: lesson.number }) },
            { label: t("title") },
          ]}
        />
        <p className="text-label uppercase text-primary">
          {t("title")} · {lt("lessonN", { number: lesson.number })}
        </p>
        <h1 className="text-h3">{tr(lesson.title, locale)}</h1>
      </header>
      <QuizRunner
        storageKey={`qq.quiz.${user!.id}.${discipline.slug}.${lesson.slug}`}
        questions={quiz}
        nextHref={next ? `${base}/${next.slug}` : null}
        lessonHref={`${base}/${lesson.slug}`}
      />
    </LessonShell>
  );
}
