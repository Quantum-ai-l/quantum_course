import type { MyCourseProgress, Syllabus } from "./content";

/**
 * Номера закрытых модулей для навигации курса (ТЗ общее, 3.1): записанному — по данным
 * сервера, гостю и незаписанному — все, кроме модуля для ознакомления.
 * Сам доступ проверяет сервер; здесь — только замки в интерфейсе.
 */
export function lockedModules(d: Pick<Syllabus, "modules">, progress: MyCourseProgress | null): number[] {
  return d.modules
    .filter((m) =>
      progress?.enrolled ? (progress.modules.find((x) => x.number === m.number)?.status ?? "locked") === "locked" : !m.is_preview,
    )
    .map((m) => m.number);
}
