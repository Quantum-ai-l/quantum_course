import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LessonQuiz } from "@/components/lesson/LessonQuiz";
import { LessonShell } from "@/components/lesson/LessonShell";
import { NoAccess } from "@/components/lesson/NoAccess";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { LinkButton } from "@/components/ui/LinkButton";
import { redirect } from "@/i18n/routing";
import { getModuleTasks, getMyProgress, getSyllabus } from "@/lib/content";
import { lockedModules } from "@/lib/course-state";
import { getCurrentUser } from "@/lib/session";

type Params = Promise<{ locale: string; slug: string; number: string; taskId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug, number, taskId } = await params;
  const course = await getSyllabus(slug, locale);
  const task = course?.modules.find((m) => String(m.number) === number)?.tasks.find((x) => x.quiz_id === taskId);
  const t = await getTranslations({ locale, namespace: "quiz" });
  if (!course || !task) return {};
  return { title: `${task.title || t("controlTitle")} · ${course.code} · QazQuantum`, robots: { index: false } };
}

/**
 * Контрольное задание модуля (экран 7а, ТЗ фронтенда, 5.2а): как самопроверка, но верные
 * ответы — только после сдачи (60%); сдача может открыть следующий модуль.
 * Только записанному и в открытом модуле — иначе экран «нет доступа».
 */
export default async function ModuleTaskPage({ params }: { params: Params }) {
  const { locale, slug, number, taskId } = await params;
  setRequestLocale(locale);
  const course = await getSyllabus(slug, locale);
  const mod = course?.modules.find((m) => String(m.number) === number);
  const task = mod?.tasks.find((x) => x.quiz_id === taskId && x.kind === "task");
  if (!course || !mod || !task) notFound();

  const self = `/disciplines/${slug}/modules/${mod.number}/tasks/${task.quiz_id}`;
  const user = await getCurrentUser();
  if (!user) redirect({ href: { pathname: "/login", query: { next: self } }, locale });

  const t = await getTranslations("quiz");
  const nav = await getTranslations("nav");
  const syl = await getTranslations("syllabus");
  const progress = await getMyProgress(slug, locale);
  const tasks = await getModuleTasks(slug, mod.number, locale);
  const lessons = course.lessons.filter((l) => l.module === mod.number);
  const first = lessons[0] ?? course.lessons[0];

  // нет доступа: не записан или модуль ещё закрыт (сервер ответил 403)
  const isAdmin = user?.role === "admin";
  const enrolled = progress?.enrolled ?? false;
  const prevIndex = course.modules.findIndex((m) => m.number === mod.number) - 1;
  const prev = prevIndex >= 0 ? course.modules[prevIndex]! : null;
  const prevTasks = prev ? (progress?.modules.find((m) => m.number === prev.number)?.tasks ?? []) : [];

  return (
    <LessonShell discipline={course} currentNumber={first?.number ?? 0} completed={progress?.completed ?? []} locked={lockedModules(course, progress)}>
      <header className="flex flex-col gap-4 pt-4">
        <Breadcrumbs
          label={syl("breadcrumbs")}
          items={[
            { href: "/disciplines", label: nav("disciplines") },
            { href: `/disciplines/${slug}`, label: course.code },
            { label: syl("module", { number: mod.number }) },
          ]}
        />
        <p className="text-label uppercase text-primary">
          {t("controlTitle")} · {syl("module", { number: mod.number })}
        </p>
        <h1 className="text-h3">{task.title}</h1>
      </header>
      {tasks || isAdmin ? (
        <LessonQuiz
          quizId={task.quiz_id}
          locale={locale}
          nextHref={null}
          lessonHref={`/disciplines/${slug}`}
          courseSlug={slug}
          finishedActions={
            <LinkButton href={`/disciplines/${slug}`} variant="secondary">
              {t("toSyllabus")}
            </LinkButton>
          }
        />
      ) : (
        <NoAccess
          access={enrolled ? "module_locked" : "enrollment_required"}
          discipline={{ id: course.id, slug }}
          moduleNumber={mod.number}
          unlock={prev ? { module: prev.number, tasks: prevTasks.filter((x) => !x.passed) } : null}
          returnTo={self}
        />
      )}
    </LessonShell>
  );
}
