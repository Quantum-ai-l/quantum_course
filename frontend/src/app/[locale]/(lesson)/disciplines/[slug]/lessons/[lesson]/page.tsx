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
import { getCompletedLessons, getLesson, getTerms, tr } from "@/lib/demo";
import { getCurrentUser } from "@/lib/session";

type Params = Promise<{ locale: string; slug: string; lesson: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug, lesson } = await params;
  const data = await getLesson(slug, lesson);
  if (!data) return {};
  return { title: `${tr(data.lesson.title, locale)} · ${data.discipline.code} · QazQuantum` };
}

/**
 * Гостю на закрытом занятии показывается начало — всё до второго раздела —
 * и предложение войти (ТЗ фронтенда, 5.1).
 */
function guestPreview(html: string): string {
  const second = html.indexOf("<h2", html.indexOf("<h2") + 1);
  return second > 0 ? html.slice(0, second) : html;
}

export default async function LessonPage({ params }: { params: Params }) {
  const { locale, slug, lesson: lessonSlug } = await params;
  setRequestLocale(locale);
  const data = await getLesson(slug, lessonSlug);
  if (!data) notFound();

  const t = await getTranslations("lesson");
  const nav = await getTranslations("nav");
  const syl = await getTranslations("syllabus");
  const user = await getCurrentUser();
  const { discipline, lesson, module, prev, next, content, quiz } = data;
  const completed = user ? await getCompletedLessons(discipline.slug) : [];
  const locked = !user && !lesson.isPreview;
  const allTerms = await getTerms(locale);
  const lessonTerms = content ? allTerms.filter((term) => content.terms.includes(term.slug)) : [];
  const base = `/disciplines/${discipline.slug}/lessons`;

  const aside = content ? (
    <>
      <LessonToc items={content.toc} />
      {lessonTerms.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-label uppercase text-muted">{t("lessonTerms")}</p>
          <ul className="flex flex-col gap-1">
            {lessonTerms.map((term) => (
              <li key={term.slug}>
                <Link href={`/glossary/${term.slug}`} className="text-code text-quantum hover:underline">
                  {tr(term.term, locale)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  ) : undefined;

  return (
    <LessonShell discipline={discipline} locale={locale} currentNumber={lesson.number} completed={completed} aside={aside}>
      <header className="flex flex-col gap-4 pt-4">
        <Breadcrumbs
          label={syl("breadcrumbs")}
          items={[
            { href: "/disciplines", label: nav("disciplines") },
            { href: `/disciplines/${discipline.slug}`, label: discipline.code },
            { label: t("lessonN", { number: lesson.number }) },
          ]}
        />
        <p className="text-label uppercase text-primary">
          {t("moduleLesson", { module: module.number, lesson: lesson.number })}
        </p>
        <h1 className="text-h2">{tr(lesson.title, locale)}</h1>
        <p className="font-mono text-code text-muted">
          {syl("minutes", { count: lesson.durationMin })} · {lesson.parts.map((p) => syl(`part.${p}`)).join(", ")}
        </p>
      </header>

      {/* Перевода нет — показываем русскую версию с плашкой */}
      {content && content.locale !== locale && <Notice kind="info">{t("onlyRussian")}</Notice>}

      {!content ? (
        <EmptyState title={t("pendingTitle")} text={t("pendingText")}>
          <LinkButton href={`/disciplines/${discipline.slug}`} variant="secondary">
            {t("toSyllabus")}
          </LinkButton>
        </EmptyState>
      ) : locked ? (
        <>
          <LessonContent html={guestPreview(content.html)} locale={locale} colabUrl={content.colabUrl} />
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
        </>
      ) : (
        <LessonContent html={content.html} locale={locale} colabUrl={content.colabUrl} />
      )}

      {/* Низ занятия: одно главное действие — самопроверка; соседние занятия */}
      <footer className="mt-12 flex flex-col gap-6 border-t border-line pt-6 print:hidden">
        {quiz && !locked && (
          <LinkButton href={`${base}/${lesson.slug}/quiz`} className="self-start">
            {t("toQuiz")} <ArrowRight aria-hidden="true" size={16} strokeWidth={1.5} />
          </LinkButton>
        )}
        <div className="flex flex-wrap justify-between gap-4">
          {prev ? (
            <Link href={`${base}/${prev.slug}`} className="inline-flex items-center gap-2 text-primary hover:underline">
              <ArrowLeft aria-hidden="true" size={16} strokeWidth={1.5} />
              {t("lessonN", { number: prev.number })}. {tr(prev.title, locale)}
            </Link>
          ) : (
            <span />
          )}
          {next && (
            <Link href={`${base}/${next.slug}`} className="inline-flex items-center gap-2 text-right text-primary hover:underline">
              {t("lessonN", { number: next.number })}. {tr(next.title, locale)}
              <ArrowRight aria-hidden="true" size={16} strokeWidth={1.5} />
            </Link>
          )}
        </div>
      </footer>
    </LessonShell>
  );
}
