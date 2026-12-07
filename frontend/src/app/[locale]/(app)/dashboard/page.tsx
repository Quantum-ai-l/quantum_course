import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { CourseRow } from "@/components/app/CourseRow";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkButton } from "@/components/ui/LinkButton";
import { ProgressLine } from "@/components/ui/ProgressLine";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { LabStatus } from "@/components/app/LabStatus";
import { Link } from "@/i18n/routing";
import { getDashboard } from "@/lib/content";
import { getCurrentUser } from "@/lib/session";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "app.nav" });
  return { title: `${t("overview")} · QazQuantum` };
}

export default async function DashboardPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("app.dashboard");
  const format = await getFormatter();
  const [user, dash] = await Promise.all([getCurrentUser(), getDashboard(locale)]);
  const cont = dash?.continue ?? null;
  // отложенные курсы в кабинете не показываются — они в «Моих курсах», списком «Отложенные»
  const courses = (dash?.courses ?? []).filter((c) => c.status !== "dropped");
  const labs = dash?.labs ?? [];
  const quizzes = dash?.recent_quizzes ?? [];
  const stats = dash?.stats ?? { lessons_done: 0, quizzes_passed: 0, labs_accepted: 0, hours: 0 };
  const firstName = user?.name.split(/\s+/)[0] ?? "";

  if (courses.length === 0) {
    return (
      <>
        <h1 className="text-h3">{t("greetingNew", { name: firstName })}</h1>
        <EmptyState title={t("emptyTitle")} text={t("emptyText")}>
          <LinkButton href="/disciplines">{t("emptyAction")}</LinkButton>
        </EmptyState>
      </>
    );
  }

  const labsInWork = labs.filter((l) => l.state !== "accepted");

  return (
    <>
      <h1 className="text-h3">{t("greeting", { name: firstName })}</h1>

      {/* Продолжить: одно главное действие экрана */}
      {cont && (
        <section aria-labelledby="continue" className="flex flex-col gap-6 rounded border border-line p-6 md:flex-row md:items-end md:justify-between">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <p className="text-label uppercase text-primary">
              {t("continueLabel")} · <span className="font-mono">{cont.discipline.code}</span> · {t("module", { number: cont.module.number })}
            </p>
            <h2 id="continue" className="text-h4">
              {t("lesson", { number: cont.lesson.number })}. {cont.lesson.title}
            </h2>
            <p className="text-muted">
              {cont.discipline.title}
              {cont.step && cont.steps > 0 && <span className="font-mono text-code"> · {t("stepOf", { step: cont.step, total: cont.steps })}</span>}
            </p>
            <div className="flex max-w-120 items-center gap-4 pt-2">
              <ProgressLine value={cont.total ? cont.done / cont.total : 0} label={t("courseProgress")} />
              <span className="whitespace-nowrap font-mono text-code text-muted">
                {t("lessonsOf", { done: cont.done, total: cont.total })}
              </span>
            </div>
          </div>
          <LinkButton
            href={`/disciplines/${cont.discipline.slug}/lessons/${cont.lesson.slug}${cont.step ? `?step=${cont.step}` : ""}`}
            className="shrink-0"
          >
            {t("continue")} <ArrowRight aria-hidden="true" size={16} strokeWidth={1.5} />
          </LinkButton>
        </section>
      )}

      <div className="grid gap-12 lg:grid-cols-aside">
        {/* Мои курсы */}
        <section aria-labelledby="courses" className="flex flex-col gap-6">
          <div className="flex items-baseline justify-between gap-4">
            <SectionHeading id="courses" title={t("coursesTitle")} />
            <Link href="/dashboard/courses" className="text-primary hover:underline">{t("all")}</Link>
          </div>
          <ul className="border-t border-line">
            {courses.map((c) => (
              <li key={c.discipline.slug} className="border-b border-line">
                <CourseRow course={c} />
              </li>
            ))}
          </ul>
        </section>

        <div className="flex flex-col gap-12">
          {/* Лабораторные в работе */}
          <section aria-labelledby="labs" className="flex flex-col gap-4">
            <SectionHeading id="labs" title={t("labsTitle")} />
            {labsInWork.length === 0 ? (
              <p className="text-muted">{t("labsEmpty")}</p>
            ) : (
              <ul className="border-t border-line">
                {labsInWork.map(({ id, title, discipline, state, step }) => (
                  <li key={id} className="flex flex-col gap-1 border-b border-line py-4">
                    <Link href={`/labs/${id}/${step}`} className="font-medium text-ink hover:text-primary">
                      {title}
                    </Link>
                    <span className="flex flex-wrap items-center gap-x-4 text-label">
                      <span className="font-mono text-muted">{discipline.code}</span>
                      <LabStatus state={state} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Последние тесты */}
          <section aria-labelledby="quizzes" className="flex flex-col gap-4">
            <SectionHeading id="quizzes" title={t("quizzesTitle")} />
            {quizzes.length === 0 ? (
              <p className="text-muted">{t("quizzesEmpty")}</p>
            ) : (
              <ul className="border-t border-line">
                {quizzes.map((q) => (
                  <li key={q.attempt_id} className="flex items-start justify-between gap-4 border-b border-line py-4">
                    <span className="flex flex-col gap-1">
                      <Link href={`/disciplines/${q.discipline.slug}/lessons/${q.lesson.slug}/quiz`} className="text-ink hover:text-primary">
                        {t("lesson", { number: q.lesson.number })}. {q.lesson.title}
                      </Link>
                      <span className="font-mono text-label text-muted">{format.dateTime(new Date(q.finished_at), { dateStyle: "short" })}</span>
                    </span>
                    <span className="whitespace-nowrap font-mono text-code font-medium text-ink">
                      {q.score} / {q.max_score}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Итоговые числа */}
      <section aria-label={t("statsLabel")}>
        <dl className="grid grid-cols-2 border-y border-line md:grid-cols-4">
          {(
            [
              ["lessonsDone", stats.lessons_done],
              ["quizzesPassed", stats.quizzes_passed],
              ["labsAccepted", stats.labs_accepted],
              ["hours", format.number(stats.hours)],
            ] as const
          ).map(([key, value], i) => (
            <div key={key} className={`flex flex-col-reverse gap-1 py-6 md:px-6 ${i > 0 ? "md:border-l md:border-line" : "md:pl-0"}`}>
              <dt className="text-label uppercase text-muted">{t(`stat.${key}`)}</dt>
              <dd className="font-mono text-h3 font-medium text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
