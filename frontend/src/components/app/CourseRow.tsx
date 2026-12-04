import { Check } from "lucide-react";
import { getFormatter, getNow, getTranslations } from "next-intl/server";
import { EnrollButton, PostponeCourse } from "@/components/course/CourseActions";
import { ProgressLine } from "@/components/ui/ProgressLine";
import { Link } from "@/i18n/routing";
import type { Dashboard } from "@/lib/content";

type Course = Dashboard["courses"][number];

/**
 * Строка курса в кабинете: код, название, «5 из 14 занятий», полоса прогресса, последнее действие.
 * withActions — для «Моих курсов»: «Отложить курс» у активного, «Вернуться к курсу» у отложенного,
 * отметка «Пройден» у пройденного (ТЗ фронтенда, 5.5).
 */
export async function CourseRow({ course, withActions = false }: { course: Course; withActions?: boolean }) {
  const t = await getTranslations("app.dashboard");
  const tc = await getTranslations("app.courses");
  const format = await getFormatter();
  const now = await getNow();
  const { discipline: d, done, total, last_activity: lastActivity } = course;
  return (
    <div className="flex flex-col gap-4 py-6 md:flex-row md:items-center md:justify-between">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="flex flex-wrap items-center gap-4">
          <span className="font-mono text-label text-primary">{d.code}</span>
          {course.status === "completed" && (
            <span className="inline-flex items-center gap-1 text-label uppercase text-success">
              <Check aria-hidden="true" size={14} strokeWidth={2} /> {tc("completedMark")}
            </span>
          )}
        </span>
        <Link href={`/disciplines/${d.slug}`} className="font-serif text-h4 font-semibold text-ink hover:text-primary">
          {d.title}
        </Link>
        <div className="flex max-w-120 items-center gap-4">
          <ProgressLine value={total ? done / total : 0} label={t("courseProgress")} />
          <span className="whitespace-nowrap font-mono text-code text-muted">{t("lessonsOf", { done, total })}</span>
        </div>
        {lastActivity && (
          <span className="font-mono text-label text-muted">
            {t("lastActivity")}: {format.relativeTime(new Date(lastActivity), now)}
          </span>
        )}
      </div>
      <div className="flex w-fit shrink-0 flex-col items-center gap-2">
        {course.status === "dropped" ? (
          <EnrollButton disciplineId={course.id} label={tc("returnToCourse")} variant="secondary" />
        ) : (
          <Link
            href={`/disciplines/${d.slug}`}
            className="inline-flex h-11 shrink-0 items-center justify-center rounded border border-ink px-6 font-medium text-ink hover:bg-surface"
          >
            {t("open")}
          </Link>
        )}
        {withActions && course.status === "active" && <PostponeCourse disciplineId={course.id} center />}
      </div>
    </div>
  );
}
