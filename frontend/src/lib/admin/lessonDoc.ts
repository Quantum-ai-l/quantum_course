/**
 * Занятие в редакторе: шаги, блоки шагов по языкам, вопросы шагов, контрольный тест
 * (backend/app/api/v1/admin_lessons.py) и преобразования API ↔ редактор.
 */
import type { QuizDraftQuestion } from "@/components/admin/QuizEditor";
import type { CircuitDef } from "@/lib/demo";
import { blockId, fileIdOf, type Block } from "./blocks";
import type { Status, Texts } from "./courseApi";

export type Lang = "kk" | "ru" | "en";
export const LANG_LIST: Lang[] = ["kk", "ru", "en"];

export type StepKind = "theory" | "question";

/** Шаг в редакторе; id = null — ещё не сохранён. key — постоянный ключ на экране. */
export type StepDraft = {
  key: string;
  id: string | null;
  kind: StepKind;
  titles: Texts;
  blocks: Record<Lang, Block[]>;
  question: QuizDraftQuestion | null;
};

export type Meta = { titles: Texts; slug: string; duration_min: number; colab_url: string };
export type LessonDoc = { meta: Meta; steps: StepDraft[]; quiz: QuizDraftQuestion[] };

export type ApiBlock = {
  type: Block["type"];
  text?: string | null;
  level?: 2 | 3 | null;
  anchor?: string | null;
  ordered?: boolean | null;
  kind?: "goals" | "analogy" | "note" | "try" | "remember" | null;
  tex?: string | null;
  python?: string | null;
  qiskit?: string | null;
  pennylane?: string | null;
  alt?: string | null;
  caption?: string | null;
  circuit_id?: string | null;
  file_id?: string | null;
};
export type ApiStep = { id: string; number: number; kind: StepKind; titles: Texts; filled: Lang[] };
export type ApiCircuit = { id: string; title: string; definition: CircuitDef };
export type CourseInfo = { id: string; code: string; slug: string; modules: { id: string; number: number; title: string }[] };
export type StepsResponse = {
  lesson: {
    id: string;
    number: number;
    slug: string;
    titles: Partial<Texts>;
    duration_min: number | null;
    colab_url: string | null;
    status: Status;
    module_id: string;
  };
  discipline: CourseInfo;
  steps: ApiStep[];
  circuits: ApiCircuit[];
};
export type QuizResponse = { id: string | null; pass_ratio: number; questions: QuizDraftQuestion[] };

/** Блок API → блок редактора (и обратно): поля те же, имена как в lesson_blocks. */
export function fromApi(b: ApiBlock): Block {
  const id = blockId();
  switch (b.type) {
    case "heading": return { id, type: "heading", level: b.level ?? 2, text: b.text ?? "", anchor: b.anchor ?? "" };
    case "paragraph": return { id, type: "paragraph", text: b.text ?? "" };
    case "list": return { id, type: "list", ordered: Boolean(b.ordered), text: b.text ?? "" };
    case "callout": return { id, type: "callout", kind: b.kind ?? "note", text: b.text ?? "" };
    case "formula": return { id, type: "formula", tex: b.tex ?? "" };
    case "code": return { id, type: "code", python: b.python ?? "", qiskit: b.qiskit ?? "", pennylane: b.pennylane ?? "" };
    case "figure": return { id, type: "figure", src: b.file_id ? `/api/v1/files/${b.file_id}` : "", alt: b.alt ?? "", caption: b.caption ?? "" };
    case "circuit": return { id, type: "circuit", circuitId: b.circuit_id ?? "" };
    case "table": return { id, type: "table", text: b.text ?? "", caption: b.caption ?? "" };
  }
}

export function toApi(b: Block): ApiBlock {
  switch (b.type) {
    case "heading": return { type: b.type, level: b.level, text: b.text, anchor: b.anchor || null };
    case "paragraph": return { type: b.type, text: b.text };
    case "list": return { type: b.type, ordered: b.ordered, text: b.text };
    case "callout": return { type: b.type, kind: b.kind, text: b.text };
    case "formula": return { type: b.type, tex: b.tex };
    case "code": return { type: b.type, python: b.python, qiskit: b.qiskit, pennylane: b.pennylane };
    case "figure": return { type: b.type, file_id: fileIdOf(b.src), alt: b.alt, caption: b.caption };
    case "circuit": return { type: b.type, circuit_id: b.circuitId };
    case "table": return { type: b.type, text: b.text, caption: b.caption || null };
  }
}

/** Сравнение наборов блоков без учёта id (id выдаются при загрузке заново). */
export const sameBlocks = (a: Block[], b: Block[]) => JSON.stringify(a.map(toApi)) === JSON.stringify(b.map(toApi));

/** Тело PUT /admin/steps/{id}/question. */
export const questionBody = (q: QuizDraftQuestion) => ({
  kind: q.kind ?? "single",
  prompts: q.prompts,
  explanations: q.explanations,
  options: q.options,
  correct: q.correct,
  accepted: q.accepted ?? [],
});

const comparable = (s: StepDraft) => ({
  id: s.id,
  kind: s.kind,
  titles: s.titles,
  blocks: LANG_LIST.map((l) => s.blocks[l].map(toApi)),
  question: s.question && questionBody(s.question),
});

export const sameDoc = (a: LessonDoc, b: LessonDoc) =>
  JSON.stringify([a.meta, a.steps.map(comparable), a.quiz]) === JSON.stringify([b.meta, b.steps.map(comparable), b.quiz]);

export const newStep = (kind: StepKind): StepDraft => ({
  key: blockId(),
  id: null,
  kind,
  titles: { kk: "", ru: "", en: "" },
  blocks: { kk: [], ru: [], en: [] },
  question: null,
});

/** Есть ли у шага содержимое на языке — для отметки «нет перевода». */
export const stepFilled = (s: StepDraft, l: Lang) =>
  s.kind === "theory"
    ? s.blocks[l].length > 0
    : Boolean(s.question?.prompts[l].trim() && s.question.options.every((o) => o.texts[l].trim()));
