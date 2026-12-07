import { CIRCUITS, ENROLLMENTS, LAB_SUBMISSIONS, PROGRESS, QUIZ_ATTEMPTS } from "./me";
import { CIRCUITS as LESSON_CIRCUITS, LESSON_CONTENT, QUIZZES } from "./lessons";
import { LAB_DETAILS } from "./labs";
import { DEVICES, DISCIPLINES, LIBRARY, TERMS, type Locale, type Tr } from "./data";

export type * from "./data";
export type { CircuitDef, CircuitOp, QuizQuestion, TocItem } from "./lessons";
export type { LabDetails } from "./labs";

/**
 * Перевод поля с откатом на русский (как в API: нет перевода — русская версия).
 * `fallback` подсказывает странице, что нужно показать плашку «только на русском».
 */
export function tr(value: Tr, locale: string): string {
  return value[locale as Locale] ?? value.ru;
}
export function hasTr(value: Tr, locale: string): boolean {
  return value[locale as Locale] !== undefined;
}

export type CatalogFilter = { q?: string; lang?: string };

export async function getDisciplines(locale: string, filter: CatalogFilter = {}) {
  const q = filter.q?.trim().toLowerCase();
  return DISCIPLINES.filter((d) => {
    if (filter.lang && !d.languages.includes(filter.lang as Locale)) return false;
    if (!q) return true;
    return [d.code, tr(d.title, locale), tr(d.summary, locale)].some((s) => s.toLowerCase().includes(q));
  });
}

export async function getDiscipline(slug: string) {
  return DISCIPLINES.find((d) => d.slug === slug) ?? null;
}

export async function getStats() {
  const d = DISCIPLINES[0];
  return {
    lessons: d.lessons.length,
    labs: d.labs.length,
    maxQubits: Math.max(...DEVICES.map((x) => x.qubits)),
  };
}

/** Термины, отсортированные по алфавиту выбранного языка. */
export async function getTerms(locale: string, q?: string) {
  const needle = q?.trim().toLowerCase();
  return TERMS.filter(
    (t) =>
      !needle ||
      tr(t.term, locale).toLowerCase().includes(needle) ||
      tr(t.definition, locale).toLowerCase().includes(needle),
  ).sort((a, b) => tr(a.term, locale).localeCompare(tr(b.term, locale), locale));
}

export async function getLibrary() {
  return LIBRARY;
}

export async function getDevices() {
  return DEVICES;
}

// ---------- личный кабинет ----------


export type LabState = "not_started" | "draft" | "accepted";

/** Курсы пользователя с прогрессом: сколько занятий пройдено, последнее действие. */
export async function getMyCourses() {
  return ENROLLMENTS.map((e) => {
    const d = DISCIPLINES.find((x) => x.slug === e.discipline)!;
    const progress = PROGRESS.filter((p) => p.discipline === d.slug);
    const done = progress.filter((p) => p.status === "completed").length;
    const attempts = QUIZ_ATTEMPTS.filter((a) => a.discipline === d.slug);
    const avgQuiz = attempts.length
      ? attempts.reduce((s, a) => s + a.score / a.maxScore, 0) / attempts.length
      : null;
    const labsAccepted = LAB_SUBMISSIONS.filter((s) => s.discipline === d.slug && s.status === "accepted").length;
    const last = [...progress].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    return { discipline: d, done, total: d.lessons.length, avgQuiz, labsAccepted, lastActivity: last?.updatedAt ?? null };
  });
}

/** Главное на обзоре: последнее незавершённое занятие (или следующее после последнего пройденного). */
export async function getContinue() {
  const last = [...PROGRESS].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  if (!last) return null;
  const d = DISCIPLINES.find((x) => x.slug === last.discipline)!;
  const number = last.status === "completed" ? last.lessonNumber + 1 : last.lessonNumber;
  const lesson = d.lessons.find((l) => l.number === number);
  if (!lesson) return null;
  const mod = d.modules.find((m) => m.number === lesson.module)!;
  const anchor = last.status === "in_progress" ? last.lastAnchor : undefined;
  const done = PROGRESS.filter((p) => p.discipline === d.slug && p.status === "completed").length;
  return { discipline: d, lesson, module: mod, anchor, done, total: d.lessons.length };
}

export async function getMyStats() {
  return {
    lessonsDone: PROGRESS.filter((p) => p.status === "completed").length,
    quizzesPassed: QUIZ_ATTEMPTS.filter((a) => a.score / a.maxScore >= 0.6).length,
    labsAccepted: LAB_SUBMISSIONS.filter((s) => s.status === "accepted").length,
    hours: Math.round(PROGRESS.reduce((s, p) => s + p.timeSpentSec, 0) / 360) / 10,
  };
}

export async function getRecentQuizzes(limit = 4) {
  return QUIZ_ATTEMPTS.slice(0, limit).map((a) => {
    const d = DISCIPLINES.find((x) => x.slug === a.discipline)!;
    return { ...a, discipline: d, lesson: d.lessons.find((l) => l.number === a.lessonNumber)! };
  });
}

/** Все лабораторные курсов пользователя со статусом его работы. */
export async function getMyLabs() {
  return ENROLLMENTS.flatMap((e) => {
    const d = DISCIPLINES.find((x) => x.slug === e.discipline)!;
    return d.labs.map((lab) => {
      const sub = LAB_SUBMISSIONS.find((s) => s.discipline === d.slug && s.labId === lab.id);
      const state: LabState = sub ? sub.status : "not_started";
      return { discipline: d, lab, lesson: d.lessons.find((l) => l.number === lab.lessonNumber)!, state, submission: sub ?? null };
    });
  });
}

export async function getMyCircuits() {
  return CIRCUITS;
}

// ---------- занятие ----------

/** Занятие по адресу: курс, модуль, соседние занятия, содержимое (или null, если его ещё нет). */
export async function getLesson(slug: string, lessonSlug: string) {
  const discipline = DISCIPLINES.find((d) => d.slug === slug);
  const lesson = discipline?.lessons.find((l) => l.slug === lessonSlug);
  if (!discipline || !lesson) return null;
  const i = discipline.lessons.indexOf(lesson);
  return {
    discipline,
    lesson,
    module: discipline.modules.find((m) => m.number === lesson.module)!,
    prev: discipline.lessons[i - 1] ?? null,
    next: discipline.lessons[i + 1] ?? null,
    content: discipline.slug === "qc101" ? (LESSON_CONTENT[lesson.number] ?? null) : null,
    quiz: discipline.slug === "qc101" ? (QUIZZES[lesson.number] ?? null) : null,
  };
}

export async function getCircuit(id: string) {
  return LESSON_CIRCUITS[id] ?? null;
}

/** Пройденные занятия пользователя в курсе — для галочек в навигации курса. */
export async function getCompletedLessons(slug: string) {
  return PROGRESS.filter((p) => p.discipline === slug && p.status === "completed").map((p) => p.lessonNumber);
}

// ---------- лабораторная работа ----------

export async function getLab(id: string) {
  for (const d of DISCIPLINES) {
    const lab = d.labs.find((l) => l.id === id);
    const details = LAB_DETAILS[id];
    if (lab && details) {
      return { discipline: d, lab, details, lesson: d.lessons.find((l) => l.number === lab.lessonNumber)! };
    }
  }
  return null;
}
