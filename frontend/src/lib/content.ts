import { headers } from "next/headers";
import type { CircuitDef, TocItem } from "@/lib/demo";
import { auth } from "./auth";

/**
 * Контент из FastAPI для серверных компонентов (ТЗ фронтенда, 1: публичные страницы — на сервере).
 * Внутри Docker адрес API — API_INTERNAL_URL (http://backend:8000), снаружи — NEXT_PUBLIC_API_URL.
 * Тексты приходят уже на нужном языке (или русские, если перевода нет).
 */
const BASE = process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";

/** JWT вошедшего пользователя для API; гость — null. */
async function userToken(): Promise<string | null> {
  try {
    const res = await auth.api.getToken({ headers: await headers() });
    return res?.token ?? null;
  } catch {
    return null;
  }
}

export class ApiUnavailable extends Error {}

/** GET к API; 404 → null. Ошибки сети и 5xx — исключение (страница покажет экран ошибки). */
async function get<T>(path: string, { withUser = false, private: isPrivate = false } = {}): Promise<T | null> {
  const token = withUser ? await userToken() : null;
  // личные данные без токена не запрашиваем: ответ был бы 401
  if (isPrivate && !token) return null;
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      // Контент меняется в редакторе — не кешируем: ISR страницы решает, как часто пересобирать
      cache: "no-store",
    });
  } catch (e) {
    throw new ApiUnavailable(String(e));
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new ApiUnavailable(`${res.status} ${path}`);
  return (await res.json()) as T;
}

export type Part = "theory" | "qiskit" | "pennylane" | "quiz" | "device";

/** Контрольное задание модуля: отдельное задание или контрольный тест занятия. */
export type ControlTask = {
  quiz_id: string;
  kind: "task" | "lesson";
  title: string;
  lesson: { number: number; slug: string } | null;
  questions: number;
  need: number;
};

/** То же с результатом пользователя (GET /me/disciplines/{slug}/progress). */
export type TaskResult = ControlTask & {
  passed: boolean;
  best: { score: number; max_score: number } | null;
  attempts: number;
};

/** Доступ к занятию (ТЗ бэкенда, 7.4). */
export type LessonAccess = "open" | "login_required" | "enrollment_required" | "module_locked";

export type Syllabus = {
  id: string;
  code: string;
  slug: string;
  credits: number;
  semester: number;
  updated_at: string;
  title: string;
  summary: string;
  languages: ("kk" | "ru" | "en")[];
  outcomes: string[];
  sequential: boolean;
  modules: { number: number; title: string; is_preview: boolean; tasks: ControlTask[] }[];
  lessons: { id: string; number: number; slug: string; module: number; duration_min: number; is_preview: boolean; title: string; parts: Part[] }[];
  labs: { id: string; number: number; title: string; goal: string; lesson_number: number | null; requires_device: boolean; device: string | null; min_fidelity: number | null }[];
  authors: { name: string; role: string }[];
};

export type LessonData = {
  id: string;
  discipline: { id: string; slug: string; code: string; title: string };
  module: { number: number; title: string };
  lesson: { number: number; slug: string; title: string; duration_min: number; is_preview: boolean; colab_url: string | null; parts: Part[] };
  prev: { number: number; slug: string; title: string } | null;
  next: { number: number; slug: string; title: string } | null;
  content: { locale: string; html: string; toc: TocItem[] } | null;
  translated: boolean;
  access: LessonAccess;
  locked: boolean;
  /** При module_locked: несданные задания предыдущего модуля */
  unlock: { module: number; tasks: TaskResult[] } | null;
  enrolled: boolean;
  terms: Record<string, { term: string; definition: string }>;
  circuits: Record<string, { title: string; definition: CircuitDef }>;
  quiz_id: string | null;
  quiz_is_control: boolean;
};

export type LibraryEntry = {
  id: string;
  kind: "textbook" | "article" | "online" | "appendix";
  authors: string | null;
  title: string;
  source: string | null;
  year: number | null;
  url: string | null;
  doi: string | null;
  file_url: string | null;
  discipline: string | null;
};

const q = (params: Record<string, string>) => new URLSearchParams(params).toString();

export const getSyllabus = (slug: string, locale: string) => get<Syllabus>(`/disciplines/${encodeURIComponent(slug)}?${q({ locale })}`);

export const getLessonData = (slug: string, lesson: string, locale: string) =>
  get<LessonData>(`/disciplines/${encodeURIComponent(slug)}/lessons/${encodeURIComponent(lesson)}?${q({ locale })}`, { withUser: true });

export const getLibraryFor = async (discipline: string) => (await get<LibraryEntry[]>(`/library?${q({ discipline })}`)) ?? [];

/** Навигация курса: то, что нужно LessonShell и CourseNav. */
export type CourseOutline = Pick<Syllabus, "slug" | "code" | "title"> & {
  modules: Pick<Syllabus["modules"][number], "number" | "title">[];
  lessons: Pick<Syllabus["lessons"][number], "number" | "slug" | "module" | "title">[];
};

export type TermEntryApi = {
  slug: string;
  term: string;
  definition: string;
  en: string | null;
  lessons: { number: number; slug: string; discipline: string }[];
};

export const getTermsApi = async (locale: string, query = "") =>
  (await get<TermEntryApi[]>(`/terms?${q({ locale, q: query })}`)) ?? [];

export const getLibraryAll = async () => (await get<LibraryEntry[]>("/library")) ?? [];

export const getTermApi = (slug: string, locale: string) => get<TermEntryApi>(`/terms/${encodeURIComponent(slug)}?${q({ locale })}`);

export type CatalogItem = {
  code: string;
  slug: string;
  credits: number | null;
  semester: number | null;
  title: string;
  summary: string;
  languages: ("kk" | "ru" | "en")[];
  lessons_count: number;
  labs_count: number;
  uses_spinq: boolean;
};

export const getCatalog = async (locale: string, filter: { q?: string; lang?: string } = {}) =>
  (await get<CatalogItem[]>(`/disciplines?${q({ locale, q: filter.q ?? "", lang: filter.lang ?? "" })}`)) ?? [];

export type DeviceInfo = {
  id: string;
  name: string;
  model: string;
  qubits: number;
  technology: string | null;
  status: "available" | "busy" | "maintenance" | "offline";
  specs: { nuclei?: string; temperature?: string } & Record<string, unknown>;
  used_in: string[];
};

export const getDevicesApi = async () => (await get<DeviceInfo[]>("/devices")) ?? [];

// ---------- данные пользователя (только для вошедших) ----------

export type EnrollmentStatus = "active" | "completed" | "dropped";
export type ModuleStatus = "locked" | "open" | "completed";

export type MyCourseProgress = {
  /** null — не записан */
  enrollment: EnrollmentStatus | null;
  /** записан и курс не отложен */
  enrolled: boolean;
  completed_at: string | null;
  completed: number[];
  lessons: { number: number; slug: string; status: "not_started" | "in_progress" | "completed"; last_anchor: string | null }[];
  modules: { number: number; status: ModuleStatus; tasks: TaskResult[] }[];
};

/** Прогресс по курсу; гость или ошибка — пусто. */
export async function getMyProgress(slug: string, locale = "ru"): Promise<MyCourseProgress | null> {
  try {
    return await get<MyCourseProgress>(`/me/disciplines/${encodeURIComponent(slug)}/progress?${q({ locale })}`, { withUser: true, private: true });
  } catch {
    return null;
  }
}

type Ref = { slug: string; code: string; title: string };

export type Dashboard = {
  continue: {
    discipline: Ref;
    module: { number: number; title: string };
    lesson: { number: number; slug: string; title: string };
    anchor: string | null;
    done: number;
    total: number;
  } | null;
  courses: {
    id: string;
    discipline: Ref;
    status: EnrollmentStatus;
    completed_at: string | null;
    done: number;
    total: number;
    quiz_avg: number | null;
    labs_accepted: number;
    labs_total: number;
    last_activity: string | null;
  }[];
  labs: { id: string; number: number; title: string; discipline: Ref; state: "not_started" | "draft" | "accepted"; step: number }[];
  recent_quizzes: {
    attempt_id: string;
    discipline: Ref;
    lesson: { number: number; slug: string; title: string };
    score: number;
    max_score: number;
    finished_at: string;
  }[];
  stats: { lessons_done: number; quizzes_passed: number; labs_accepted: number; hours: number };
};

export const getDashboard = (locale: string) => get<Dashboard>(`/me/dashboard?${q({ locale })}`, { withUser: true, private: true });

export type ModuleTasks = {
  discipline: { id: string; slug: string; code: string; title: string };
  module: { number: number; title: string; status: ModuleStatus };
  tasks: TaskResult[];
};

/** Контрольные задания модуля; null — нет доступа (не записан, модуль закрыт) или нет модуля. */
export async function getModuleTasks(slug: string, number: number, locale: string): Promise<ModuleTasks | null> {
  try {
    return await get<ModuleTasks>(`/disciplines/${encodeURIComponent(slug)}/modules/${number}/tasks?${q({ locale })}`, {
      withUser: true,
      private: true,
    });
  } catch {
    return null;
  }
}
