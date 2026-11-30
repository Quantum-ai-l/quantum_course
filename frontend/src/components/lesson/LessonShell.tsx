import { getTranslations } from "next-intl/server";
import type { DemoDiscipline } from "@/lib/demo";
import { CourseNav } from "./CourseNav";

/**
 * Три колонки занятия (ТЗ фронтенда, 3): навигация курса 240, рабочая область 960
 * с колонкой текста 720, справа 240 (оглавление или итог теста).
 * Уже 1440 правая колонка уходит наверх в раскрывающийся блок, уже 1024 — и навигация курса.
 */
export async function LessonShell({
  discipline,
  locale,
  currentNumber,
  completed,
  aside,
  children,
}: {
  discipline: DemoDiscipline;
  locale: string;
  currentNumber: number;
  completed: number[];
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = await getTranslations("lesson");
  const nav = <CourseNav discipline={discipline} locale={locale} currentNumber={currentNumber} completed={completed} />;

  return (
    <div className="flex flex-1">
      <aside className="hidden w-60 shrink-0 border-r border-line bg-surface lg:block print:hidden">
        <div className="sticky top-15 max-h-screen overflow-y-auto pb-24">{nav}</div>
      </aside>

      <main id="content" className="min-w-0 flex-1">
        <div className="mx-auto w-full max-w-240 px-4 py-12 md:px-15">
          <div className="mx-auto flex max-w-lesson flex-col gap-4">
            <details className="rounded border border-line lg:hidden print:hidden">
              <summary className="cursor-pointer px-4 py-2 font-medium text-ink">{t("courseContents")}</summary>
              <div className="border-t border-line bg-surface">{nav}</div>
            </details>
            {aside && (
              <details className="rounded border border-line wide:hidden print:hidden">
                <summary className="cursor-pointer px-4 py-2 font-medium text-ink">{t("onThisPage")}</summary>
                <div className="border-t border-line p-4">{aside}</div>
              </details>
            )}
            {children}
          </div>
        </div>
      </main>

      {aside && (
        <aside className="hidden w-60 shrink-0 wide:block print:hidden">
          <div className="sticky top-15 flex flex-col gap-12 py-12 pr-6">{aside}</div>
        </aside>
      )}
    </div>
  );
}
