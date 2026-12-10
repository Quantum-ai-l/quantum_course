import { CourseCover } from "@/components/home/CourseCover";
import { Check, Lock } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/routing";
import type { CourseOutline } from "@/lib/content";

/**
 * Навигация курса 240 px (экран 7): название курса, модули раскрываются (<details>, без JS),
 * пройденные занятия — с галочкой, текущее — линия 2 px слева и чернильный текст.
 * Модуль текущего занятия открыт. Закрытые модули — с замком; их занятия ведут на тот же
 * экран «нет доступа» (ТЗ фронтенда, 5.1).
 */
export async function CourseNav({
  discipline,
  currentNumber,
  completed,
  locked = [],
}: {
  discipline: CourseOutline;
  currentNumber: number;
  completed: number[];
  locked?: number[];
}) {
  const t = await getTranslations("lesson");
  const current = discipline.lessons.find((l) => l.number === currentNumber);

  return (
    <nav aria-label={t("courseNav")} className="flex flex-col gap-4 py-6">
      <Link href={`/disciplines/${discipline.slug}`} className="flex flex-col gap-1 px-6 hover:text-primary">
        <CourseCover code={discipline.code} coverUrl={discipline.cover_url} sizes="192px" className="mb-2 rounded border border-line" />
        <span className="font-mono text-label text-muted">{discipline.code}</span>
        <span className="text-code font-medium text-ink">{discipline.title}</span>
      </Link>
      <div className="flex flex-col">
        {discipline.modules.map((m) => {
          const lessons = discipline.lessons.filter((l) => l.module === m.number);
          // закрытый модуль не раскрывается: только название и замок, без списка занятий
          if (locked.includes(m.number)) {
            return (
              <div
                key={m.number}
                aria-disabled="true"
                className={`flex items-start justify-between gap-2 border-t border-line px-6 py-2 text-code font-medium text-muted ${
                  current?.module === m.number ? "border-l-2 border-l-primary" : ""
                }`}
              >
                <span>
                  <span className="font-mono font-normal">{m.number}. </span>
                  {m.title}
                </span>
                <Lock aria-label={t("moduleLockedLabel")} size={14} strokeWidth={1.5} className="mt-1 shrink-0" />
              </div>
            );
          }
          return (
            <details key={m.number} open={current?.module === m.number} className="group border-t border-line">
              <summary className="flex cursor-pointer list-none items-start justify-between gap-2 px-6 py-2 text-code font-medium text-ink hover:text-primary">
                <span>
                  <span className="font-mono font-normal text-muted">{m.number}. </span>
                  {m.title}
                </span>
                <span aria-hidden="true" className="font-mono text-muted group-open:rotate-90">›</span>
              </summary>
              <ol className="pb-2">
                {lessons.map((l) => {
                  const isCurrent = l.number === currentNumber;
                  const done = completed.includes(l.number);
                  return (
                    <li key={l.slug}>
                      <Link
                        href={`/disciplines/${discipline.slug}/lessons/${l.slug}`}
                        aria-current={isCurrent ? "page" : undefined}
                        className={`flex gap-2 border-l-2 py-1 pl-6 pr-4 text-code ${
                          isCurrent ? "border-primary bg-white font-medium text-ink" : "border-transparent text-muted hover:text-primary"
                        }`}
                      >
                        <span className="w-6 shrink-0 font-mono">{String(l.number).padStart(2, "0")}</span>
                        <span className="flex-1">{l.title}</span>
                        {done && (
                          <Check aria-label={t("completed")} size={14} strokeWidth={2} className="mt-1 shrink-0 text-success" />
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ol>
            </details>
          );
        })}
      </div>
    </nav>
  );
}
