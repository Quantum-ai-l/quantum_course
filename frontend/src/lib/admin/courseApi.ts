import type { QuizDraftQuestion } from "@/components/admin/QuizEditor";
import { api, uploadImage } from "@/lib/api";

/** Ответы API редактора дисциплины (backend/app/api/v1/admin_courses.py). */
export type Texts = { kk: string; ru: string; en: string };
export type CourseLevel = "beginner" | "intermediate" | "advanced";
export const COURSE_LEVELS: CourseLevel[] = ["beginner", "intermediate", "advanced"];
export type Status ="draft" | "published" | "archived";
/** Статус курса (1.7): добавлены «На проверке» и «Возвращён». */
export type CourseStatus = "draft" | "review" | "returned" | "published" | "archived";

/** Поля проверки курса (1.7): автор, дата отправки, комментарий администратора. */
export type ReviewInfo = { list_status: CourseStatus; owner?: string | null; review_requested_at?: string | null; review_comment?: string | null; published_at?: string | null };

export type CourseListItem = ReviewInfo & { id: string; code: string; slug: string; status: Status; titles: Texts; modules: number; lessons: number; labs: number };

export type CourseStructure = ReviewInfo & {
  id: string;
  code: string;
  slug: string;
  status: Status;
  /** 1.8: slug направления и уровень; null / нет поля — не выбрано */
  direction?: string | null;
  level?: CourseLevel | null;
  /** обложка 16:9: `/api/v1/files/{id}` (копии `?w=...`), null — нет */
  cover_url?: string | null;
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
  list: (status?: CourseStatus) => api<CourseListItem[]>(`/admin/disciplines${status ? `?status=${status}` : ""}`),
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
  remove: (id: string) => api(`/admin/disciplines/${id}`, { method: "DELETE" }),
  patch: (
    id: string,
    body: Partial<{
      code: string;
      slug: string;
      sequential: boolean;
      titles: Texts;
      summaries: Texts;
      direction: string | null;
      level: CourseLevel | null;
    }>,
  ) =>
    api(`/admin/disciplines/${id}`, { method: "PATCH", body }),
  /** Обложка курса: загрузка вырезки (PUT multipart) и удаление. */
  setCover: (id: string, blob: Blob) => uploadImage<{ cover_url: string }>(`/admin/disciplines/${id}/cover`, blob),
  removeCover: (id: string) => api(`/admin/disciplines/${id}/cover`, { method: "DELETE" }),
  /** Направления для выбора в карточке курса (публичный GET, без токена). */
  directions: (locale: string) => api<{ slug: string; title: string }[]>(`/directions?locale=${locale}`, { auth: false }),
  publish: (id: string) => api(`/admin/disciplines/${id}/publish`, { method: "POST" }),
  /** 1.7: преподаватель отправляет свой курс на проверку. */
  submitReview: (id: string) => api(`/admin/disciplines/${id}/submit-review`, { method: "POST" }),
  /** 1.7: администратор возвращает курс на доработку, комментарий обязателен. */
  returnCourse: (id: string, comment: string) => api(`/admin/disciplines/${id}/return`, { method: "POST", body: { comment } }),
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
