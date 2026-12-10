import { Check, Lock } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { CourseCover } from "@/components/home/CourseCover";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { LinkButton } from "@/components/ui/LinkButton";
import { ProgressLine } from "@/components/ui/ProgressLine";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Tag } from "@/components/ui/Tag";
import { Link } from "@/i18n/routing";
import { EnrollButton, PostponeCourse } from "@/components/course/CourseActions";
import { type ControlTask, getMyProgress, getSyllabus, type ModuleStatus, type TaskResult } from "@/lib/content";
import { getCurrentUser } from "@/lib/session";
import { LIBRARY_VERSIONS } from "@/lib/versions";

export const revalidate = 300;

type Params = Promise<{ locale: string; slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  const d = await getSyllabus(slug, locale);
  if (!d) return {};
  return { title: `${d.code} · ${d.title}`, description: d.summary };
}

export default async function SyllabusPage({ params }: { params: Params }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [d, user] = await Promise.all([getSyllabus(slug, locale), getCurrentUser()]);
  if (!d) notFound();
  const progress = user ? await getMyProgress(slug, locale) : null;

  const t = await getTranslations("syllabus");
  const c = await getTranslations("catalog");
  const nav = await getTranslations("nav");
  const langName = await getTranslations("languages");
  const format = await getFormatter();
  const first = d.lessons[0];
  const totalMin = d.lessons.reduce((s, l) => s + (l.duration_min ?? 0), 0);
  const done = progress?.completed.filter((n) => d.lessons.some((l) => l.number === n)).length ?? 0;
  const total = d.lessons.length;

  // Состояние записи (ТЗ общее, 3.1): гость / не записан / записан / отложен / пройден
  const enrollment = !user ? "guest" : (progress?.enrollment ?? "none");
  const enrolled = enrollment === "active" || enrollment === "completed";
  const myModule = (n: number) => progress?.modules.find((m) => m.number === n);
  /** Состояние модуля для показа: записанному — с сервера, остальным — «для ознакомления» или замок. */
  const moduleState = (m: (typeof d.modules)[number]): ModuleStatus | "preview" =>
    enrolled ? (myModule(m.number)?.status ?? "locked") : m.is_preview ? "preview" : "locked";
  const reachable = (moduleNo: number) => {
    const m = d.modules.find((x) => x.number === moduleNo);
    return Boolean(m && (m.is_preview || (enrolled && moduleState(m) !== "locked")));
  };
  const previewLesson = d.lessons.find((l) => d.modules.find((m) => m.number === l.module)?.is_preview) ?? first;
  // «Продолжить» — первое непройденное занятие открытых модулей
  const nextLesson = d.lessons.find((l) => reachable(l.module) && !progress?.completed.includes(l.number)) ?? first;
  const prevModule = (n: number) => {
    const i = d.modules.findIndex((m) => m.number === n);
    return i > 0 ? d.modules[i - 1]!.number : null;
  };
  const taskHref = (moduleNo: number, task: ControlTask) =>
    task.kind === "lesson" && task.lesson
      ? `/disciplines/${d.slug}/lessons/${task.lesson.slug}/quiz`
      : `/disciplines/${d.slug}/modules/${moduleNo}/tasks/${task.quiz_id}`;

  return (
    <div className="mx-auto grid max-w-page gap-12 px-4 py-12 lg:grid-cols-sidebar lg:justify-between xl:px-0">
      <div className="flex min-w-0 flex-col gap-24">
        {/* Заголовок */}
        <header className="flex flex-col gap-4">
          <Breadcrumbs
            label={t("breadcrumbs")}
            items={[{ href: "/disciplines", label: nav("disciplines") }, { label: d.code }]}
          />
          <p className="font-mono text-code font-medium text-quantum">{d.code}</p>
          <h1 className="text-h2">{d.title}</h1>
          <p className="text-lesson text-text">{d.summary}</p>
        </header>

        {/* Результаты обучения */}
        <section aria-labelledby="outcomes" className="flex flex-col gap-6">
          <SectionHeading id="outcomes" label={t("outcomesLabel")} title={t("outcomesTitle")} />
          <ol className="border-t border-line">
            {d.outcomes.map((o, i) => (
              <li key={i} className="grid grid-cols-num border-b border-line py-4">
                <span className="font-mono text-code text-muted">[{String(i + 1).padStart(2, "0")}]</span>
                <span>{o}</span>
              </li>
            ))}
          </ol>
        </section>

        {/* Программа */}
        <section aria-labelledby="program" className="flex flex-col gap-6">
          <SectionHeading id="program" label={t("programLabel")} title={t("programTitle")} />
          <div className="flex flex-col gap-6">
            {d.sequential && <p className="text-muted">{t("sequentialNote")}</p>}
            {d.modules.map((m) => {
              const lessons = d.lessons.filter((l) => l.module === m.number);
              const minutes = lessons.reduce((s, l) => s + (l.duration_min ?? 0), 0);
              const state = moduleState(m);
              const prev = prevModule(m.number);
              const results = myModule(m.number)?.tasks ?? [];
              const open = state !== "locked";
              // закрытый модуль — только заголовок и замок, без занятий и заданий (как в навигации занятия);
              // открытые сворачиваются стрелкой, пройденные по умолчанию свёрнуты
              const header = (
                  <div className="flex flex-1 flex-col gap-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h3 className="flex items-baseline gap-4 text-h4">
                        {/* номер модуля крупно и жирно, слово «Модуль» — только для экранных дикторов */}
                        <span aria-hidden="true" className="shrink-0 font-serif text-h3 font-bold tabular-nums text-ink">
                          {m.number}
                        </span>
                        <span className="sr-only">{t("module", { number: m.number })}</span>
                        {m.title}
                      </h3>
                      <span className="font-mono text-label text-muted">
                        {c("lessons", { count: lessons.length })} · {t("minutes", { count: minutes })}
                      </span>
                    </div>
                    {/* состояние модуля — иконкой и текстом, не только цветом */}
                    {state === "preview" && <span className="text-[11px] uppercase leading-4 tracking-[0.08em] text-ink opacity-70">{t("modulePreview")}</span>}
                    {state === "completed" && (
                      <span className="inline-flex items-center gap-1 text-label uppercase text-success">
                        <Check aria-hidden="true" size={14} strokeWidth={2} /> {t("moduleDone")}
                      </span>
                    )}
                    {state === "locked" && (
                      <span className="inline-flex items-center gap-1 text-[11px] uppercase leading-4 tracking-[0.08em] text-muted opacity-70">
                        <Lock aria-hidden="true" size={12} strokeWidth={1.5} />
                        {enrolled && prev !== null ? t("moduleLocked", { number: prev }) : t("moduleAfterEnroll")}
                      </span>
                    )}
                  </div>
              );
              if (!open) {
                return (
                  <section key={m.number} className="rounded border border-line">
                    <div className="flex bg-surface px-4 py-4">{header}</div>
                  </section>
                );
              }
              return (
                <details key={m.number} open={state !== "completed"} className="group rounded border border-line">
                  <summary className="flex cursor-pointer list-none items-start gap-4 border-line bg-surface px-4 py-4 group-open:border-b hover:bg-line/40 [&::-webkit-details-marker]:hidden">
                    {header}
                    <span aria-hidden="true" className="mt-1 font-mono text-h4 leading-none text-muted transition-transform group-open:rotate-90 motion-reduce:transition-none">›</span>
                  </summary>
                  <ol>
                    {lessons.map((l) => (
                      <li key={l.slug} className="border-b border-line last:border-b-0">
                        <Link
                          href={`/disciplines/${d.slug}/lessons/${l.slug}`}
                          className="grid grid-cols-num items-baseline gap-y-1 px-4 py-4 hover:bg-surface md:grid-cols-lesson"
                        >
                          <span className="font-mono text-code text-muted">{String(l.number).padStart(2, "0")}</span>
                          <span className={open ? "text-ink" : "text-muted"}>
                            {!open && <Lock aria-label={t("lockedLesson")} size={14} strokeWidth={1.5} className="mr-2 inline align-[-2px]" />}
                            {l.title}
                            {progress?.completed.includes(l.number) && <span className="ml-2 text-label uppercase text-success">{t("done")}</span>}
                          </span>
                          <span className="col-start-2 font-mono text-label text-muted md:col-start-auto md:px-4">
                            {l.parts.map((p) => t(`part.${p}`)).join(", ")}
                          </span>
                          <span className="hidden text-right font-mono text-code text-ink md:block">
                            {t("minutesShort", { count: l.duration_min ?? 0 })}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ol>
                  {m.tasks.length > 0 && (
                    <div className="border-t border-line px-4 py-4">
                      <p className="mb-2 text-label uppercase text-muted">{t("tasksTitle")}</p>
                      <ul className="flex flex-col gap-2">
                        {m.tasks.map((task) => {
                          const r: TaskResult | undefined = results.find((x) => x.quiz_id === task.quiz_id);
                          const title = task.kind === "lesson" && task.lesson ? t("taskLesson", { number: task.lesson.number }) : task.title;
                          const status = !enrolled
                            ? t("taskQuestions", { count: task.questions, need: task.need })
                            : r?.passed
                              ? t("taskPassed")
                              : r?.best
                                ? t("taskBest", { score: r.best.score, total: r.best.max_score, need: task.need })
                                : t("taskNotStarted");
                          return (
                            <li key={task.quiz_id} className="flex flex-wrap items-baseline justify-between gap-2">
                              {enrolled && open ? (
                                <Link href={taskHref(m.number, task)} className="text-primary hover:underline">
                                  {title}
                                </Link>
                              ) : (
                                <span className="text-ink">{title}</span>
                              )}
                              <span className={`inline-flex items-center gap-1 font-mono text-label ${r?.passed ? "text-success" : "text-muted"}`}>
                                {r?.passed && <Check aria-hidden="true" size={14} strokeWidth={2} />}
                                {status}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </details>
              );
            })}
          </div>
        </section>

        {/* Лабораторные */}
        {d.labs.length > 0 && (
          <section aria-labelledby="labs" className="flex flex-col gap-6">
            <SectionHeading id="labs" label={t("labsLabel")} title={t("labsTitle")} />
            <ul className="border-t border-line">
              {d.labs.map((lab) => (
                <li key={lab.id} className="flex flex-col gap-2 border-b border-line py-6">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="font-mono text-label uppercase text-muted">
                      {t("lab", { number: String(lab.number).padStart(2, "0") })}
                    </span>
                    {lab.device && <Tag quantum>{lab.device}</Tag>}
                  </div>
                  <h3 className="font-sans text-base font-semibold">{lab.title}</h3>
                  <p className="text-muted">{lab.goal}</p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Авторы */}
        <section aria-labelledby="authors" className="flex flex-col gap-6">
          <SectionHeading id="authors" label={t("authorsLabel")} title={t("authorsTitle")} />
          {d.authors.length === 0 ? (
            <p className="text-muted">{t("authorsEmpty")}</p>
          ) : (
            <ul className="border-t border-line">
              {d.authors.map((a) => (
                <li key={a.name} className="flex justify-between gap-4 border-b border-line py-4">
                  <span className="font-medium text-ink">{a.name}</span>
                  <span className="text-muted">{a.role}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Боковая панель */}
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="flex flex-col gap-6 overflow-hidden rounded border border-line p-6">
          {/* обложка — верх карточки, на всю её ширину (ТЗ фронтенда, 5.0г) */}
          <CourseCover code={d.code} coverUrl={d.cover_url} sizes="(min-width: 1024px) 360px, 100vw" className="-mx-6 -mt-6 border-b border-line" />
          <div className="flex flex-col gap-2">
            <p className="text-label uppercase text-muted">{t("progress")}</p>
            <div className="flex items-baseline justify-between">
              <p className="font-serif text-h4 font-semibold text-ink">
                {t("progressValue", { done, total })}
              </p>
              <span className="font-mono text-code text-muted">{total ? Math.round((done / total) * 100) : 0}%</span>
            </div>
            <ProgressLine value={total ? done / total : 0} label={t("progress")} />
          </div>
          {/* Главная кнопка по состоянию записи (ТЗ фронтенда, 5.0а) */}
          {first && enrollment === "guest" && (
            <div className="flex flex-col gap-2">
              {previewLesson && <LinkButton href={`/disciplines/${d.slug}/lessons/${previewLesson.slug}`}>{t("startPreview")}</LinkButton>}
              <Link href={{ pathname: "/login", query: { next: `/disciplines/${d.slug}` } }} className="text-code text-primary hover:underline">
                {t("loginToEnroll")}
              </Link>
            </div>
          )}
          {first && enrollment === "none" && (
            <EnrollButton disciplineId={d.id} href={`/disciplines/${d.slug}/lessons/${nextLesson?.slug ?? first.slug}`} label={t("enroll")} />
          )}
          {first && enrollment === "dropped" && (
            <div className="flex flex-col gap-2">
              <p className="text-code text-muted">{t("postponed")}</p>
              <EnrollButton disciplineId={d.id} label={t("returnToCourse")} />
            </div>
          )}
          {first && enrollment === "active" && (
            <div className="flex flex-col gap-2">
              <LinkButton href={`/disciplines/${d.slug}/lessons/${nextLesson?.slug ?? first.slug}`}>
                {done > 0 ? t("continue") : t("start")}
              </LinkButton>
              <PostponeCourse disciplineId={d.id} center />
            </div>
          )}
          {first && enrollment === "completed" && (
            <div className="flex flex-col gap-2">
              <p className="inline-flex items-center gap-2 font-medium text-success">
                <Check aria-hidden="true" size={18} strokeWidth={2} />
                {t("courseDone", {
                  date: progress?.completed_at ? format.dateTime(new Date(progress.completed_at), { dateStyle: "medium" }) : "",
                })}
              </p>
              <LinkButton href={`/disciplines/${d.slug}/lessons/${first.slug}`} variant="secondary">
                {t("review")}
              </LinkButton>
            </div>
          )}
          <dl className="flex flex-col border-t border-line">
            {[
              [t("duration"), t("hours", { count: Math.round(totalMin / 60) })],
              [t("language"), d.languages.map((l) => langName(l)).join(", ")],
              [t("versions"), `Qiskit ${LIBRARY_VERSIONS.qiskit}, PennyLane ${LIBRARY_VERSIONS.pennylane}`],
              [t("updated"), format.dateTime(new Date(d.updated_at), { dateStyle: "short" })],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 border-b border-line py-2">
                <dt className="text-muted">{k}</dt>
                <dd className="text-right text-ink">{v}</dd>
              </div>
            ))}
          </dl>
          {d.labs.some((l) => l.requires_device) && (
            <p className="border-l-2 border-ink pl-4 text-muted">{t("deviceNote")}</p>
          )}
        </div>
      </aside>
    </div>
  );
}
