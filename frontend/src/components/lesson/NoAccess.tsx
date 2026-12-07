import { Lock } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { EnrollButton } from "@/components/course/CourseActions";
import { LinkButton } from "@/components/ui/LinkButton";
import { Link } from "@/i18n/routing";
import type { LessonAccess, TaskResult } from "@/lib/content";

/**
 * Занятие без доступа (ТЗ фронтенда, 5.1): текста занятия на странице нет совсем —
 * один экран с одним действием: войти, записаться или сдать задания предыдущего модуля.
 */
export async function NoAccess({
  access,
  discipline,
  moduleNumber,
  unlock,
  returnTo,
}: {
  access: Exclude<LessonAccess, "open">;
  discipline: { id: string; slug: string };
  moduleNumber: number;
  /** При module_locked: несданные задания предыдущего модуля */
  unlock: { module: number; tasks: TaskResult[] } | null;
  returnTo: string;
}) {
  const t = await getTranslations("lesson");
  const nav = await getTranslations("nav");
  const syl = await getTranslations("syllabus");
  const slug = discipline.slug;

  let title: string;
  let body: React.ReactNode;
  if (access === "login_required") {
    title = t("accessLoginTitle");
    body = (
      <>
        <p className="text-muted">{t("accessLoginText")}</p>
        <div className="flex flex-wrap gap-4">
          <LinkButton href={{ pathname: "/login", query: { next: returnTo } }}>{nav("login")}</LinkButton>
          <LinkButton href={{ pathname: "/register", query: { next: returnTo } }} variant="secondary">
            {t("register")}
          </LinkButton>
        </div>
      </>
    );
  } else if (access === "enrollment_required") {
    title = t("accessEnrollTitle");
    body = (
      <>
        <p className="text-muted">{t("accessEnrollText")}</p>
        <EnrollButton disciplineId={discipline.id} label={syl("enroll")} />
      </>
    );
  } else {
    const prev = unlock?.module ?? moduleNumber - 1;
    const tasks = unlock?.tasks ?? [];
    title = t("accessLockedTitle", { number: moduleNumber, prev });
    body =
      tasks.length > 0 ? (
        <>
          <p className="text-muted">{t("accessLockedText")}</p>
          <ul className="flex w-full flex-col border-t border-line">
            {tasks.map((task) => {
              const href =
                task.kind === "lesson" && task.lesson
                  ? `/disciplines/${slug}/lessons/${task.lesson.slug}/quiz`
                  : `/disciplines/${slug}/modules/${prev}/tasks/${task.quiz_id}`;
              const label = task.kind === "lesson" && task.lesson ? syl("taskLesson", { number: task.lesson.number }) : task.title;
              return (
                <li key={task.quiz_id} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line py-2">
                  <Link href={href} className="text-primary hover:underline">
                    {label}
                  </Link>
                  <span className="font-mono text-label text-muted">
                    {task.best
                      ? syl("taskBest", { score: task.best.score, total: task.best.max_score, need: task.need })
                      : syl("taskNotStarted")}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <p className="text-muted">{t("accessLockedEmpty")}</p>
      );
  }

  return (
    <section aria-labelledby="no-access" className="flex flex-col items-start gap-4 rounded border border-line bg-surface p-6">
      <Lock aria-hidden="true" size={20} strokeWidth={1.5} className="text-muted" />
      <h2 id="no-access" className="font-serif text-h4 font-semibold text-ink">
        {title}
      </h2>
      {body}
      <Link href={`/disciplines/${slug}`} className="text-code text-primary hover:underline">
        {t("toSyllabus")}
      </Link>
    </section>
  );
}
