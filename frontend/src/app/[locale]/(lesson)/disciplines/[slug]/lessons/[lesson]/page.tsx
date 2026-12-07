import { ArrowLeft, ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LessonContent } from "@/components/lesson/LessonContent";
import { LessonProgress } from "@/components/lesson/LessonProgress";
import { LessonShell } from "@/components/lesson/LessonShell";
import { LockedLessonLink } from "@/components/lesson/LockedLessonLink";
import { NoAccess } from "@/components/lesson/NoAccess";
import { QuestionStep } from "@/components/lesson/QuestionStep";
import { StepBar } from "@/components/lesson/StepBar";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkButton } from "@/components/ui/LinkButton";
import { Notice } from "@/components/ui/Notice";
import { Link } from "@/i18n/routing";
import { getLessonData, getLessonStep, getMyProgress, getSyllabus, type LessonStepItem } from "@/lib/content";
import { lockedModules } from "@/lib/course-state";
import { getCurrentUser } from "@/lib/session";

type Params = Promise<{ locale: string; slug: string; lesson: string }>;
type Search = Promise<{ step?: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug, lesson } = await params;
  const data = await getLessonData(slug, lesson, locale);
  if (!data) return {};
  return { title: `${data.lesson.title} · ${data.discipline.code} · QazQuantum` };
}

/**
 * Занятие (экран 7, ТЗ фронтенда 5.1): полоска шагов, один шаг, «Назад» / «Далее».
 * Адрес шага — `?step=N`; без него — последний шаг пользователя, для нового — первый.
 * Доступ считает сервер (`access`, ТЗ бэкенда, 7.4): без доступа содержимого шагов нет —
 * полоска видна, вместо шага экран NoAccess с одним действием.
 */
export default async function LessonPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { locale, slug, lesson: lessonSlug } = await params;
  const { step: stepParam } = await searchParams;
  setRequestLocale(locale);
  const [data, course, user] = await Promise.all([getLessonData(slug, lessonSlug, locale), getSyllabus(slug, locale), getCurrentUser()]);
  if (!data || !course) notFound();

  const t = await getTranslations("lesson");
  const st = await getTranslations("lesson.steps");
  const nav = await getTranslations("nav");
  const syl = await getTranslations("syllabus");
  const progress = user ? await getMyProgress(slug, locale) : null;
  const completed = progress?.completed ?? [];
  const { lesson, module, prev, next, locked, steps } = data;
  const base = `/disciplines/${slug}/lessons`;
  const href = `${base}/${lesson.slug}`;

  // номер шага: из адреса, иначе последний шаг пользователя; за пределами — первый
  const asked = Number(stepParam ?? data.last_step ?? 1);
  const current = Number.isInteger(asked) && asked >= 1 && asked <= steps.length ? asked : 1;
  const step = !locked && steps.length ? await getLessonStep(slug, lessonSlug, current, locale) : null;
  // показанный шаг теории сразу «открыт» — не ждём ответа на PUT прогресса
  const barSteps: LessonStepItem[] = steps.map((s) =>
    s.number === current && s.kind === "theory" && s.state === "new" ? { ...s, state: "viewed" } : s,
  );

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
  const nextLessonLabel = next ? `${t("lessonN", { number: next.number })}. ${next.title}` : "";

  // «Далее» на последнем шаге: контрольный тест занятия, иначе следующее занятие
  const isLast = current >= steps.length;
  const quizHref = data.quiz_id && data.enrolled ? `${href}/quiz` : null;
  const forward = !isLast
    ? { href: { pathname: href, query: { step: current + 1 } }, label: st("next") }
    : quizHref
      ? { href: quizHref, label: st("toControlQuiz") }
      : next && !nextLocked
        ? { href: `${base}/${next.slug}`, label: st("nextLesson") }
        : null;

  return (
    <LessonShell discipline={course} currentNumber={lesson.number} completed={completed} locked={lockedNums}>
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
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
          <h1 className="text-h2">{lesson.title}</h1>
          <p className="font-mono text-code text-muted">{syl("minutes", { count: lesson.duration_min })}</p>
        </div>
      </header>

      {steps.length > 0 && (
        <StepBar steps={barSteps} current={current} href={href} lessonDone={data.status === "completed"} />
      )}

      {locked ? (
        <NoAccess
          access={data.access as Exclude<typeof data.access, "open">}
          discipline={data.discipline}
          moduleNumber={module.number}
          unlock={data.unlock}
          returnTo={href}
        />
      ) : !step ? (
        <EmptyState title={t("pendingTitle")} text={t("pendingText")}>
          <LinkButton href={`/disciplines/${slug}`} variant="secondary">
            {t("toSyllabus")}
          </LinkButton>
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-4 border-t border-line pt-6">
          {/* Перевода шага нет — показываем русскую версию с плашкой */}
          {step.fallback_locale && <Notice kind="info">{st("onlyRussian")}</Notice>}
          {step.kind === "theory" ? (
            <>
              <h2 className="text-h3">{step.title}</h2>
              <LessonContent html={step.html} terms={step.terms} circuits={step.circuits} colabUrl={lesson.colab_url ?? undefined} />
            </>
          ) : (
            <QuestionStep step={step} locale={locale} />
          )}
          {/* прогресс пишется только записанному: чтение само на курс не записывает */}
          {data.enrolled && <LessonProgress lessonId={data.id} stepId={step.id} done={data.status === "completed"} />}
          {!data.enrolled && isLast && (
            <p className="border-l-2 border-primary pl-4 text-muted">{user ? t("previewEnrollHint") : t("previewGuestHint")}</p>
          )}
        </div>
      )}

      {/* StepNav: «Назад» / «Далее» под шагом; «Далее» активна всегда — вопрос можно пропустить */}
      {!locked && step && (
        <nav aria-label={st("navLabel")} className="mt-6 flex flex-wrap justify-between gap-4 print:hidden">
          {current > 1 ? (
            <LinkButton href={{ pathname: href, query: { step: current - 1 } }} variant="secondary">
              <ArrowLeft aria-hidden="true" size={16} strokeWidth={1.5} /> {st("prev")}
            </LinkButton>
          ) : (
            <span />
          )}
          {forward ? (
            <LinkButton href={forward.href} prefetch>
              {forward.label} <ArrowRight aria-hidden="true" size={16} strokeWidth={1.5} />
            </LinkButton>
          ) : (
            next &&
            nextLocked && (
              <LockedLessonLink label={nextLessonLabel}>
                <NoAccess
                  access={nextAccess}
                  discipline={data.discipline}
                  moduleNumber={nextModule}
                  unlock={nextUnlock}
                  returnTo={`${base}/${next.slug}`}
                />
              </LockedLessonLink>
            )
          )}
        </nav>
      )}

      {/* Соседние занятия */}
      <footer className="mt-12 flex flex-wrap justify-between gap-4 border-t border-line pt-6 print:hidden">
        {prev && !(locked && isLocked(prev.number)) ? (
          <Link href={`${base}/${prev.slug}`} className="inline-flex items-center gap-2 text-primary hover:underline">
            <ArrowLeft aria-hidden="true" size={16} strokeWidth={1.5} />
            {t("lessonN", { number: prev.number })}. {prev.title}
          </Link>
        ) : (
          <span />
        )}
        {next && nextLocked && !locked && !(isLast && !forward) && (
          <LockedLessonLink label={nextLessonLabel}>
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
            {nextLessonLabel}
            <ArrowRight aria-hidden="true" size={16} strokeWidth={1.5} />
          </Link>
        )}
      </footer>
    </LessonShell>
  );
}
