import { ArrowLeft, ArrowRight, Lock } from "lucide-react";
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
import { getLessonData, getMyProgress, getSyllabus } from "@/lib/content";
import { getCurrentUser } from "@/lib/session";

type Params = Promise<{ locale: string; slug: string; lesson: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug, lesson } = await params;
  const data = await getLessonData(slug, lesson, locale);
  if (!data) return {};
  return { title: `${data.lesson.title} · ${data.discipline.code} · QazQuantum` };
}

/**
 * Занятие (экран 7): HTML из API на выбранном языке, без перевода — русская версия с плашкой;
 * гостю на закрытом занятии сервер отдаёт только начало (до второго раздела).
 */
export default async function LessonPage({ params }: { params: Params }) {
  const { locale, slug, lesson: lessonSlug } = await params;
  setRequestLocale(locale);
  const [data, course, user] = await Promise.all([getLessonData(slug, lessonSlug, locale), getSyllabus(slug, locale), getCurrentUser()]);
  if (!data || !course) notFound();

  const t = await getTranslations("lesson");
  const nav = await getTranslations("nav");
  const syl = await getTranslations("syllabus");
  const completed = user ? ((await getMyProgress(slug))?.completed ?? []) : [];
  const { lesson, module, prev, next, content, locked, terms } = data;
  const base = `/disciplines/${slug}/lessons`;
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
    <LessonShell discipline={course} currentNumber={lesson.number} completed={completed} aside={aside}>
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

      {!content ? (
        <EmptyState title={t("pendingTitle")} text={t("pendingText")}>
          <LinkButton href={`/disciplines/${slug}`} variant="secondary">
            {t("toSyllabus")}
          </LinkButton>
        </EmptyState>
      ) : (
        <>
          <LessonContent html={content.html} terms={terms} circuits={data.circuits} colabUrl={lesson.colab_url ?? undefined} />
          {user && !locked && <LessonProgress lessonId={data.id} />}
          {locked && (
            <div className="flex flex-col items-start gap-4 rounded border border-line bg-surface p-6">
              <Lock aria-hidden="true" size={20} strokeWidth={1.5} className="text-muted" />
              <p className="font-serif text-h4 font-semibold text-ink">{t("lockedTitle")}</p>
              <p className="text-muted">{t("lockedText")}</p>
              <div className="flex flex-wrap gap-4">
                <LinkButton href={{ pathname: "/login", query: { next: `${base}/${lesson.slug}` } }}>{nav("login")}</LinkButton>
                <LinkButton href={{ pathname: "/register", query: { next: `${base}/${lesson.slug}` } }} variant="secondary">
                  {t("register")}
                </LinkButton>
              </div>
            </div>
          )}
        </>
      )}

      {/* Низ занятия: одно главное действие — самопроверка; соседние занятия */}
      <footer className="mt-12 flex flex-col gap-6 border-t border-line pt-6 print:hidden">
        {data.quiz_id && !locked && (
          <LinkButton href={`${base}/${lesson.slug}/quiz`} className="self-start">
            {t("toQuiz")} <ArrowRight aria-hidden="true" size={16} strokeWidth={1.5} />
          </LinkButton>
        )}
        <div className="flex flex-wrap justify-between gap-4">
          {prev ? (
            <Link href={`${base}/${prev.slug}`} className="inline-flex items-center gap-2 text-primary hover:underline">
              <ArrowLeft aria-hidden="true" size={16} strokeWidth={1.5} />
              {t("lessonN", { number: prev.number })}. {prev.title}
            </Link>
          ) : (
            <span />
          )}
          {next && (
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
