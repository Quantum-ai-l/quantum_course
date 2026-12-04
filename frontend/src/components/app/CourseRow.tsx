import { getFormatter, getNow, getTranslations } from "next-intl/server";
import { ProgressLine } from "@/components/ui/ProgressLine";
import { Link } from "@/i18n/routing";
import type { Dashboard } from "@/lib/content";

type Course = Dashboard["courses"][number];

/** Строка курса в кабинете: код, название, «5 из 14 занятий», полоса прогресса, последнее действие. */
export async function CourseRow({ course }: { course: Course }) {
  const t = await getTranslations("app.dashboard");
  const format = await getFormatter();
  const now = await getNow();
  const { discipline: d, done, total, last_activity: lastActivity } = course;
  return (
    <div className="flex flex-col gap-4 py-6 md:flex-row md:items-center md:justify-between">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="font-mono text-label text-primary">{d.code}</span>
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
      <Link
        href={`/disciplines/${d.slug}`}
        className="inline-flex h-11 shrink-0 items-center justify-center rounded border border-ink px-6 font-medium text-ink hover:bg-surface"
      >
        {t("open")}
      </Link>
    </div>
  );
}
