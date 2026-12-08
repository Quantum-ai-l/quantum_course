import type { CircuitDef } from "@/lib/demo";

/**
 * Состояние сохранения схемы в конструкторе (ТЗ фронтенда, 5.3, «Сохранение на сервере»).
 * Сравниваем снимок «название + схема» с тем, что ушло на сервер в последний раз.
 */
export type SaveStatus = "saving" | "saved" | "dirty" | "clean";

/** Снимок для сравнения: пробелы по краям названия не считаются правкой. */
export function snapshotOf(title: string, def: CircuitDef): string {
  return JSON.stringify([title.trim(), def]);
}

/**
 * saving — идёт запрос; dirty — есть правки после последнего сохранения;
 * saved — всё на сервере; clean — новая схема без правок (на сервере её ещё нет, сообщать нечего).
 */
export function saveStatus(current: string, saved: string | null, persisted: boolean, saving: boolean): SaveStatus {
  if (saving) return "saving";
  if (current !== saved) return "dirty";
  return persisted ? "saved" : "clean";
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
