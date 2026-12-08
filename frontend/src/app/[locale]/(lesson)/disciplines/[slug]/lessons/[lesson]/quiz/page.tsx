import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LessonShell } from "@/components/lesson/LessonShell";
import { LessonQuiz } from "@/components/lesson/LessonQuiz";
import { NoAccess } from "@/components/lesson/NoAccess";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { redirect } from "@/i18n/routing";
import { getLessonData, getMyProgress, getSyllabus } from "@/lib/content";
import { lockedModules } from "@/lib/course-state";
import { getCurrentUser } from "@/lib/session";

type Params = Promise<{ locale: string; slug: string; lesson: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug, lesson } = await params;
  const course = await getSyllabus(slug, locale);
  const current = course?.lessons.find((l) => l.slug === lesson);
  const t = await getTranslations({ locale, namespace: "quiz" });
  if (!current) return {};
  return { title: `${t("controlQuiz")} · ${current.title} · QazQuantum`, robots: { index: false } };
}

/**
 * Контрольный тест занятия (экран 8, ТЗ фронтенда 5.2б); самопроверка — шаги-вопросы занятия. Только для записанных на курс
 * и в открытом модуле (ТЗ бэкенда, 7.4); гость уходит на вход и возвращается сюда.
 * Курс, занятие и попытка — из API; ответы проверяет сервер.
 */
export default async function QuizPage({ params }: { params: Params }) {
  const { locale, slug, lesson: lessonSlug } = await params;
  setRequestLocale(locale);
  const [course, data] = await Promise.all([getSyllabus(slug, locale), getLessonData(slug, lessonSlug, locale)]);
  const index = course?.lessons.findIndex((l) => l.slug === lessonSlug) ?? -1;
  const lesson = course?.lessons[index];
  if (!course || !lesson || !data?.quiz_id) notFound();

  const base = `/disciplines/${slug}/lessons`;
  const user = await getCurrentUser();
  if (!user) redirect({ href: { pathname: "/login", query: { next: `${base}/${lesson.slug}/quiz` } }, locale });

  const t = await getTranslations("quiz");
  const nav = await getTranslations("nav");
  const syl = await getTranslations("syllabus");
  const lt = await getTranslations("lesson");
  const progress = await getMyProgress(slug, locale);
  const completed = progress?.completed ?? [];
  const next = course.lessons[index + 1];
  // тесты — только записанному (администратору — всегда)
  const access = data.access !== "open" ? data.access : data.enrolled || user?.role === "admin" ? "open" : "enrollment_required";
  const title = t("controlQuiz");

  return (
    <LessonShell discipline={course} currentNumber={lesson.number} completed={completed} locked={lockedModules(course, progress)}>
      <header className="flex flex-col gap-4 pt-4">
        <Breadcrumbs
          label={syl("breadcrumbs")}
          items={[
            { href: "/disciplines", label: nav("disciplines") },
            { href: `/disciplines/${slug}`, label: course.code },
            { href: `${base}/${lesson.slug}`, label: lt("lessonN", { number: lesson.number }) },
            { label: title },
          ]}
        />
        <p className="text-label uppercase text-muted">
          {title} · {lt("lessonN", { number: lesson.number })}
        </p>
        <h1 className="text-h3">{lesson.title}</h1>
      </header>
      {access === "open" ? (
        <LessonQuiz
          quizId={data.quiz_id}
          locale={locale}
          nextHref={next ? `${base}/${next.slug}` : null}
          lessonHref={`${base}/${lesson.slug}`}
          courseSlug={slug}
          confirmUnanswered
        />
      ) : (
        <NoAccess
          access={access}
          discipline={data.discipline}
          moduleNumber={data.module.number}
          unlock={data.unlock}
          returnTo={`${base}/${lesson.slug}/quiz`}
        />
      )}
    </LessonShell>
  );
}
