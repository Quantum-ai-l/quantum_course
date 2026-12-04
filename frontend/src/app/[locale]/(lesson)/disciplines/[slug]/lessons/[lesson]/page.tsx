import { ArrowLeft, ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LessonContent } from "@/components/lesson/LessonContent";
import { LessonShell } from "@/components/lesson/LessonShell";
import { LessonToc } from "@/components/lesson/LessonToc";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkButton } from "@/components/ui/LinkButton";
import { Notice } from "@/components/ui/Notice";
import { Link } from "@/i18n/routing";
import { LessonProgress } from "@/components/lesson/LessonProgress";
import { LockedLessonLink } from "@/components/lesson/LockedLessonLink";
import { NoAccess } from "@/components/lesson/NoAccess";
import { getLessonData, getMyProgress, getSyllabus } from "@/lib/content";
import { lockedModules } from "@/lib/course-state";
import { getCurrentUser } from "@/lib/session";

type Params = Promise<{ locale: string; slug: string; lesson: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug, lesson } = await params;
  const data = await getLessonData(slug, lesson, locale);
  if (!data) return {};
  return { title: `${data.lesson.title} · ${data.discipline.code} · QazQuantum` };
}

/**
 * Занятие (экран 7): HTML из API на выбранном языке, без перевода — русская версия с плашкой.
 * Доступ считает сервер (`access`, ТЗ бэкенда, 7.4): без доступа текста нет совсем —
 * вместо него экран NoAccess с одним действием.
 */
export default async function LessonPage({ params }: { params: Params }) {
  const { locale, slug, lesson: lessonSlug } = await params;
  setRequestLocale(locale);
  const [data, course, user] = await Promise.all([getLessonData(slug, lessonSlug, locale), getSyllabus(slug, locale), getCurrentUser()]);
  if (!data || !course) notFound();

  const t = await getTranslations("lesson");
  const nav = await getTranslations("nav");
  const syl = await getTranslations("syllabus");
  const progress = user ? await getMyProgress(slug, locale) : null;
  const completed = progress?.completed ?? [];
  const { lesson, module, prev, next, content, locked, terms } = data;
  const base = `/disciplines/${slug}/lessons`;
  // Соседние занятия в закрытом модуле: со страницы закрытого занятия ссылки на них нет,
  // с открытого — вместо перехода окно «нет доступа» (ТЗ общее, 3.1)
  const lockedNums = lockedModules(course, progress);
  const moduleOf = (n: number) => course.lessons.find((l) => l.number === n)?.module;
  const isLocked = (n: number) => lockedNums.includes(moduleOf(n) ?? -1);
  const nextLocked = next ? isLocked(next.number) : false;
  const nextAccess = !user ? "login_required" : !progress?.enrolled ? "enrollment_required" : "module_locked";
  const nextModule = next ? (moduleOf(next.number) ?? module.number) : module.number;
  const nextPrevModule = course.modules[course.modules.findIndex((m) => m.number === nextModule) - 1];
  const nextUnlock = nextPrevModule
    ? {
        module: nextPrevModule.number,
        tasks: (progress?.modules.find((m) => m.number === nextPrevModule.number)?.tasks ?? []).filter((x) => !x.passed),
      }
    : null;
  const lessonTerms = Object.entries(terms).sort(([, a], [, b]) => a.term.localeCompare(b.term, locale));

  const aside = content ? (
    <>
      <LessonToc items={content.toc} />
      {lessonTerms.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-label uppercase text-muted">{t("lessonTerms")}</p>
          <ul className="flex flex-col gap-1">
            {lessonTerms.map(([termSlug, term]) => (
              <li key={termSlug}>
                <Link href={`/glossary/${termSlug}`} className="text-code text-quantum hover:underline">
                  {term.term}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  ) : undefined;

  return (
    <LessonShell
      discipline={course}
      currentNumber={lesson.number}
      completed={completed}
      locked={lockedNums}
      aside={locked ? undefined : aside}
    >
      <header className="flex flex-col gap-4 pt-4">
        <Breadcrumbs
          label={syl("breadcrumbs")}
          items={[
            { href: "/disciplines", label: nav("disciplines") },
            { href: `/disciplines/${slug}`, label: data.discipline.code },
            { label: t("lessonN", { number: lesson.number }) },
          ]}
        />
        <p className="text-label uppercase text-primary">{t("moduleLesson", { module: module.number, lesson: lesson.number })}</p>
        <h1 className="text-h2">{lesson.title}</h1>
        <p className="font-mono text-code text-muted">
          {syl("minutes", { count: lesson.duration_min })} · {lesson.parts.map((p) => syl(`part.${p}`)).join(", ")}
        </p>
      </header>

      {/* Перевода нет — показываем русскую версию с плашкой */}
      {content && !data.translated && <Notice kind="info">{t("onlyRussian")}</Notice>}

      {locked ? (
        <NoAccess
          access={data.access as Exclude<typeof data.access, "open">}
          discipline={data.discipline}
          moduleNumber={module.number}
          unlock={data.unlock}
          returnTo={`${base}/${lesson.slug}`}
        />
      ) : !content ? (
        <EmptyState title={t("pendingTitle")} text={t("pendingText")}>
          <LinkButton href={`/disciplines/${slug}`} variant="secondary">
            {t("toSyllabus")}
          </LinkButton>
        </EmptyState>
      ) : (
        <>
          <LessonContent html={content.html} terms={terms} circuits={data.circuits} colabUrl={lesson.colab_url ?? undefined} />
          {/* прогресс пишется только записанному: чтение само на курс не записывает */}
          {data.enrolled && <LessonProgress lessonId={data.id} />}
          {!data.enrolled && (
            <p className="border-l-2 border-primary pl-4 text-muted">{user ? t("previewEnrollHint") : t("previewGuestHint")}</p>
          )}
        </>
      )}

      {/* Низ занятия: одно главное действие — тест занятия (записанному); соседние занятия */}
      <footer className="mt-12 flex flex-col gap-6 border-t border-line pt-6 print:hidden">
        {data.quiz_id && !locked && data.enrolled && (
          <LinkButton href={`${base}/${lesson.slug}/quiz`} className="self-start">
            {data.quiz_is_control ? t("toControlQuiz") : t("toQuiz")} <ArrowRight aria-hidden="true" size={16} strokeWidth={1.5} />
          </LinkButton>
        )}
        <div className="flex flex-wrap justify-between gap-4">
          {prev && !(locked && isLocked(prev.number)) ? (
            <Link href={`${base}/${prev.slug}`} className="inline-flex items-center gap-2 text-primary hover:underline">
              <ArrowLeft aria-hidden="true" size={16} strokeWidth={1.5} />
              {t("lessonN", { number: prev.number })}. {prev.title}
            </Link>
          ) : (
            <span />
          )}
          {next && nextLocked && !locked && (
            <LockedLessonLink label={`${t("lessonN", { number: next.number })}. ${next.title}`}>
              <NoAccess
                access={nextAccess}
                discipline={data.discipline}
                moduleNumber={nextModule}
                unlock={nextUnlock}
                returnTo={`${base}/${next.slug}`}
              />
            </LockedLessonLink>
          )}
          {next && !nextLocked && (
            <Link href={`${base}/${next.slug}`} className="inline-flex items-center gap-2 text-right text-primary hover:underline">
              {t("lessonN", { number: next.number })}. {next.title}
              <ArrowRight aria-hidden="true" size={16} strokeWidth={1.5} />
            </Link>
          )}
        </div>
      </footer>
    </LessonShell>
  );
}
