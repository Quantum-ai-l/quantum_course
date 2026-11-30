import type { Block } from "./blocks";
import type { QuizQuestion } from "@/lib/demo";
import { DISCIPLINES } from "@/lib/demo/data";
import { LESSON_BLOCKS } from "@/lib/demo/admin";
import { QUIZZES } from "@/lib/demo/lessons";
import { LAB_DETAILS } from "@/lib/demo/labs";

/** Перевод в админке: пустая строка = перевода нет. */
export type L10n = { kk: string; ru: string; en: string };
export const l10n = (v: { ru: string; kk?: string; en?: string }): L10n => ({ ru: v.ru, kk: v.kk ?? "", en: v.en ?? "" });
export const missingLangs = (...fields: L10n[]) =>
  (["kk", "ru", "en"] as const).filter((l) => fields.some((f) => !f[l].trim()));

export type Status = "draft" | "published";

export type AdminLesson = {
  id: string;
  module: string;
  number: number;
  slug: string;
  title: L10n;
  durationMin: number;
  colabUrl: string;
  isPreview: boolean;
  status: Status;
};

export type AdminModule = { id: string; number: number; title: L10n };
export type AdminLabRef = { id: string; number: number; title: L10n };

export type AdminCourse = {
  id: string;
  code: string;
  slug: string;
  credits: number;
  semester: number;
  status: Status;
  title: L10n;
  summary: L10n;
  modules: AdminModule[];
  lessons: AdminLesson[];
  labs: AdminLabRef[];
};

/** Содержимое занятия по языкам: блоки и тест (lesson_blocks, quizzes) */
export type LessonDoc = { blocks: Record<"kk" | "ru" | "en", Block[]>; quiz: Record<"kk" | "ru" | "en", QuizQuestion[]> };

export type AdminLab = {
  id: string;
  title: L10n;
  goal: L10n;
  requiresDevice: boolean;
  minFidelity: number;
  starterCircuit: string | null;
  referenceCircuit: string | null;
  demoRun: Record<string, number> | null;
  quiz: Record<"kk" | "ru" | "en", QuizQuestion[]>;
  status: Status;
};

export const lessonKey = (course: string, slug: string) => `${course}--${slug}`;

export function initialCourses(): AdminCourse[] {
  return DISCIPLINES.map((d) => ({
    id: d.slug,
    code: d.code,
    slug: d.slug,
    credits: d.credits,
    semester: d.semester,
    status: "published",
    title: l10n(d.title),
    summary: l10n(d.summary),
    modules: d.modules.map((m) => ({ id: `${d.slug}-m${m.number}`, number: m.number, title: l10n(m.title) })),
    lessons: d.lessons.map((l) => ({
      id: lessonKey(d.slug, l.slug),
      module: `${d.slug}-m${l.module}`,
      number: l.number,
      slug: l.slug,
      title: l10n(l.title),
      durationMin: l.durationMin,
      colabUrl: "",
      isPreview: l.isPreview,
      status: "published",
    })),
    labs: d.labs.map((l) => ({ id: l.id, number: l.number, title: l10n(l.title) })),
  }));
}

/** Начальное содержимое по id занятия: ищется по slug, а не по номеру — номер меняется при перестановке. */
export function initialLessonDoc(id: string): LessonDoc {
  const [course, slug] = id.split("--");
  const number = course === "qc101" ? DISCIPLINES.find((d) => d.slug === course)?.lessons.find((l) => l.slug === slug)?.number : undefined;
  return {
    blocks: { ru: number ? (LESSON_BLOCKS[number] ?? []) : [], kk: [], en: [] },
    quiz: { ru: number ? (QUIZZES[number] ?? []) : [], kk: [], en: [] },
  };
}

export function initialLab(id: string): AdminLab | null {
  const [course, number] = id.split("--");
  for (const d of DISCIPLINES) {
    const lab = d.labs.find((l) => l.id === id || (d.slug === course && String(l.number) === number));
    if (!lab) continue;
    const det = LAB_DETAILS[lab.id];
    return {
      id,
      title: l10n(lab.title),
      goal: l10n(lab.goal),
      requiresDevice: lab.requiresDevice,
      minFidelity: lab.minFidelity,
      starterCircuit: null,
      referenceCircuit: "demo-bell",
      demoRun: det?.demoRun.counts ?? null,
      quiz: { ru: det?.quiz ?? [], kk: [], en: [] },
      status: "published",
    };
  }
  return null;
}

/** Перенумерация занятий по порядку модулей и позиции — номера сквозные по курсу. */
export function renumber(course: AdminCourse): AdminCourse {
  const order = new Map(course.modules.map((m, i) => [m.id, i]));
  const lessons = [...course.lessons]
    .sort((a, b) => (order.get(a.module)! - order.get(b.module)!) || a.number - b.number)
    .map((l, i) => ({ ...l, number: i + 1 }));
  return { ...course, modules: course.modules.map((m, i) => ({ ...m, number: i + 1 })), lessons };
}

/** Перед публикацией дисциплины у неё, модулей и опубликованных занятий должен быть русский текст (ТЗ бэкенда, 7.1). */
export function publishProblems(c: AdminCourse): string[] {
  const out: string[] = [];
  if (!c.title.ru.trim()) out.push("courseTitle");
  if (c.modules.some((m) => !m.title.ru.trim())) out.push("moduleTitle");
  if (c.lessons.some((l) => l.status === "published" && !l.title.ru.trim())) out.push("lessonTitle");
  return out;
}

export const STORE = {
  courses: "qq.admin.courses",
  lesson: (id: string) => `qq.admin.lesson.${id}`,
  lessonDraft: (id: string) => `qq.admin.lesson.${id}.draft`,
  lab: (id: string) => `qq.admin.lab.${id}`,
  users: "qq.admin.users",
  devices: "qq.admin.devices",
  glossary: "qq.admin.glossary",
  library: "qq.admin.library",
  audit: "qq.admin.audit",
};
