import { getTranslations } from "next-intl/server";
import type { CourseOutline } from "@/lib/content";
import { CourseNav } from "./CourseNav";

/**
 * Раскладка занятия (ТЗ фронтенда, 3 и 5.1): навигация курса 240 и рабочая область с колонкой
 * текста 720. Без правой колонки область — 1200 (занятие по шагам, 1.5); с правой (итог теста)
 * — 960 + 240, уже 1440 правая колонка уходит наверх в раскрывающийся блок.
 * Уже 1024 навигация курса тоже уходит наверх.
 */
export async function LessonShell({
  discipline,
  currentNumber,
  completed,
  locked,
  aside,
  children,
}: {
  discipline: CourseOutline;
  currentNumber: number;
  completed: number[];
  /** Номера закрытых модулей — замок в навигации */
  locked?: number[];
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = await getTranslations("lesson");
  const nav = <CourseNav discipline={discipline} currentNumber={currentNumber} completed={completed} locked={locked} />;

  return (
    <div className="flex flex-1">
      <aside className="hidden w-60 shrink-0 border-r border-line bg-surface lg:block print:hidden">
        <div className="sticky top-15 max-h-screen overflow-y-auto pb-24">{nav}</div>
      </aside>

      <main id="content" className="min-w-0 flex-1">
        <div className={`mx-auto w-full ${aside ? "max-w-240" : "max-w-page"} px-4 py-12 md:px-15`}>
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
