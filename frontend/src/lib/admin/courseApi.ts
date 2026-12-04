import type { QuizDraftQuestion } from "@/components/admin/QuizEditor";
import { api } from "@/lib/api";

/** Ответы API редактора дисциплины (backend/app/api/v1/admin_courses.py). */
export type Texts = { kk: string; ru: string; en: string };
export type Status = "draft" | "published" | "archived";

export type CourseListItem = { id: string; code: string; slug: string; status: Status; titles: Texts; modules: number; lessons: number; labs: number };

export type CourseStructure = {
  id: string;
  code: string;
  slug: string;
  credits: number | null;
  semester: number | null;
  status: Status;
  /** «Модули по порядку» */
  sequential: boolean;
  titles: Texts;
  summaries: Texts;
  modules: { id: string; number: number; is_preview: boolean; titles: Texts; tasks: { id: string; titles: Texts }[] }[];
  lessons: { id: string; module_id: string; number: number; slug: string; status: Status; titles: Texts }[];
  labs: { id: string; number: number; titles: Texts }[];
};

const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

/** Контрольное задание модуля в редакторе (GET/PUT /admin/quizzes/{id}). */
export type TaskDoc = {
  id: string;
  pass_ratio: number;
  titles: Texts;
  questions: QuizDraftQuestion[];
  module: { id: string; number: number; discipline_id: string } | null;
};

export const courseApi = {
  list: () => api<CourseListItem[]>("/admin/disciplines"),
  /** По id или по slug (старые адреса вида /admin/disciplines/qc101). */
  async get(idOrSlug: string) {
    let id = idOrSlug;
    if (!isUuid(idOrSlug)) {
      const found = (await courseApi.list()).find((c) => c.slug === idOrSlug);
      if (!found) throw new Error("NOT_FOUND");
      id = found.id;
    }
    return api<CourseStructure>(`/admin/disciplines/${id}`);
  },
  create: (body: { code: string; slug: string; title_ru: string }) => api<{ id: string }>("/admin/disciplines", { method: "POST", body }),
  patch: (
    id: string,
    body: Partial<{ code: string; slug: string; credits: number; semester: number; sequential: boolean; titles: Texts; summaries: Texts }>,
  ) =>
    api(`/admin/disciplines/${id}`, { method: "PATCH", body }),
  publish: (id: string) => api(`/admin/disciplines/${id}/publish`, { method: "POST" }),
  unpublish: (id: string) => api(`/admin/disciplines/${id}/unpublish`, { method: "POST" }),
  addModule: (id: string, titles: Partial<Texts>) => api<{ id: string }>(`/admin/disciplines/${id}/modules`, { method: "POST", body: { titles } }),
  patchModule: (moduleId: string, body: Partial<{ titles: Texts; is_preview: boolean }>) =>
    api(`/admin/modules/${moduleId}`, { method: "PATCH", body }),
  addTask: (moduleId: string, titles: Partial<Texts>) => api<TaskDoc>(`/admin/modules/${moduleId}/tasks`, { method: "POST", body: { titles } }),
  getTask: (taskId: string) => api<TaskDoc>(`/admin/quizzes/${taskId}`),
  putTask: (taskId: string, body: { titles: Texts; pass_ratio: number; questions: QuizDraftQuestion[] }) =>
    api<TaskDoc>(`/admin/quizzes/${taskId}`, { method: "PUT", body }),
  deleteTask: (taskId: string) => api(`/admin/quizzes/${taskId}`, { method: "DELETE" }),
  deleteModule: (moduleId: string) => api(`/admin/modules/${moduleId}`, { method: "DELETE" }),
  addLesson: (moduleId: string, title_ru: string) => api<{ id: string }>(`/admin/modules/${moduleId}/lessons`, { method: "POST", body: { title_ru } }),
  deleteLesson: (lessonId: string) => api(`/admin/lessons/${lessonId}`, { method: "DELETE" }),
  lessonStatus: (lessonId: string, status: "draft" | "published") => api(`/admin/lessons/${lessonId}/status`, { method: "PUT", body: { status } }),
  reorder: (id: string, modules: { id: string; lessons: string[] }[]) => api(`/admin/disciplines/${id}/reorder`, { method: "POST", body: { modules } }),
};
