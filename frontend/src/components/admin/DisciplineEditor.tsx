"use client";

import { ArrowDown, ArrowUp, ClipboardCheck, FlaskConical, GripVertical, Plus, Save, Trash2 } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ImageUploadButton } from "@/components/ui/ImageUploadButton";
import { Notice } from "@/components/ui/Notice";
import { Link, useRouter } from "@/i18n/routing";
import { ApiError } from "@/lib/api";
import { COURSE_LEVELS, courseApi, type CourseLevel, type CourseStructure, type Texts } from "@/lib/admin/courseApi";
import { useAdmin } from "./AdminContext";
import { AdminHeader, Area, CommentDialog, ConfirmDialog, CourseStatusMark, Field, LangTabs, PublishDot, Select, Toggle, type Lang } from "./ui";

const DRAG = "application/x-qq-lesson";
const missing = (...fields: Texts[]) => (["kk", "ru", "en"] as const).filter((l) => fields.some((f) => !f[l].trim()));

/** direction — slug, level — значение или "" (не выбрано) */
type Card = { code: string; slug: string; titles: Texts; summaries: Texts; direction: string; level: CourseLevel | "" };

/**
 * Редактор дисциплины (ТЗ фронтенда, 5.7) на API: дерево модулей и занятий (перетаскивание
 * и кнопки вверх/вниз → POST /reorder), карточка курса и модуля с вкладками языков,
 * публикация с проверкой русских текстов на сервере.
 */
export function DisciplineEditor({ id }: { id: string }) {
  const t = useTranslations("admin.course");
  const format = useFormatter();
  const te = useTranslations("errors");
  const [deleting, setDeleting] = useState(false);
  const [removingCover, setRemovingCover] = useState(false);
  const { isTeacher, refresh: refreshAdmin } = useAdmin();
  const [returning, setReturning] = useState(false);
  const router = useRouter();
  const [course, setCourse] = useState<CourseStructure | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lang, setLang] = useState<Lang>("ru");
  const [selectedModule, setSelectedModule] = useState<string | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const [moduleTitles, setModuleTitles] = useState<Texts | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string; items?: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const locale = useLocale();
  const [directions, setDirections] = useState<{ slug: string; title: string }[]>([]);
  /** Ошибки проверки по полям карточки (publish / submit-review) */
  const [fieldErrors, setFieldErrors] = useState<{ direction?: boolean; level?: boolean }>({});
  const [confirmDelete, setConfirmDelete] = useState<{ kind: "module" | "lesson"; id: string; count?: number; title?: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const c = await courseApi.get(id);
      setCourse(c);
      setCard({
        code: c.code,
        slug: c.slug,
        titles: c.titles,
        summaries: c.summaries,
        direction: c.direction ?? "",
        level: c.level ?? "",
      });
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof ApiError ? e.code : e instanceof Error ? e.message : "NETWORK_ERROR");
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    courseApi.directions(locale).then(setDirections, () => setDirections([]));
  }, [locale]);

  const mod = course?.modules.find((m) => m.id === selectedModule) ?? null;
  useEffect(() => setModuleTitles(mod ? { ...mod.titles } : null), [mod]);

  /** Действие с сервером: занятость, ошибка по коду, перезагрузка структуры. */
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    setNotice(null);
    setFieldErrors({});
    try {
      await fn();
      await load();
      void refreshAdmin();
      if (ok) setNotice({ kind: "success", text: ok });
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "NETWORK_ERROR";
      // ошибки по полям направления и уровня показываем у самих полей
      const errs = e instanceof ApiError ? e.errors : [];
      const onField = { direction: errs.some((x) => x.field === "direction"), level: errs.some((x) => x.field === "level") };
      setFieldErrors(onField);
      const rest = errs.filter((x) => x.field !== "direction" && x.field !== "level");
      // ошибки проверки перед публикацией и отправкой на проверку — списком
      const items = e instanceof ApiError && code === "PUBLISH_MISSING_RU" ? [...new Set(rest.map((x) => t(`problem.${x.code}`)))] : [];
      if (!items.length && (onField.direction || onField.level)) {
        setNotice({ kind: "error", text: t("problemsTitle") });
        return;
      }
      setNotice(items.length ? { kind: "error", text: t("problemsTitle"), items } : { kind: "error", text: te.has(code) ? te(code) : t("actionError", { code }) });
    } finally {
      setBusy(false);
    }
  };

  if (loadError) return <p className="p-12 text-danger">{t("loadError", { code: loadError })}</p>;
  if (!course || !card) return <p className="p-12 text-muted">{t("loading")}</p>;

  /** Преподаватель не правит курс «На проверке» (1.7) */
  const readOnly = isTeacher && course.list_status === "review";
  const lock = busy || readOnly;
  const reviewDate = course.review_requested_at ? format.dateTime(new Date(course.review_requested_at), { dateStyle: "short" }) : "";

  /** Удаление курса: админу — любого; преподавателю — только не на проверке (то, что курс уже публиковался, проверяет сервер) */
  // преподаватель удаляет только свой курс, который ни разу не публиковался и не на проверке
  const canDelete =
    !isTeacher || ((course.list_status === "draft" || course.list_status === "returned") && !course.published_at);
  const removeCourse = async () => {
    setDeleting(false);
    setBusy(true);
    try {
      await courseApi.remove(course.id);
      void refreshAdmin();
      router.push("/admin/disciplines");
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "NETWORK_ERROR";
      setNotice({ kind: "error", text: code === "FORBIDDEN" ? t("deleteForbidden") : te.has(code) ? te(code) : t("actionError", { code }) });
      setBusy(false);
    }
  };

  const lessonsOf = (moduleId: string) => course.lessons.filter((l) => l.module_id === moduleId).sort((a, b) => a.number - b.number);

  /** Новый порядок: занятие `lessonId` — в модуль `moduleId` перед `beforeId` (или в конец). */
  const move = (lessonId: string, moduleId: string, beforeId: string | null) => {
    const order = course.modules.map((m) => ({ id: m.id, lessons: lessonsOf(m.id).map((l) => l.id).filter((x) => x !== lessonId) }));
    const target = order.find((m) => m.id === moduleId)!;
    const at = beforeId ? target.lessons.indexOf(beforeId) : -1;
    target.lessons.splice(at < 0 ? target.lessons.length : at, 0, lessonId);
    void run(() => courseApi.reorder(course.id, order));
  };
  const shift = (lessonId: string, moduleId: string, dir: -1 | 1) => {
    const list = lessonsOf(moduleId);
    const i = list.findIndex((l) => l.id === lessonId);
    const j = i + dir;
    if (j >= 0 && j < list.length) return move(lessonId, moduleId, dir > 0 ? (list[j + 1]?.id ?? null) : list[j]!.id);
    // за край модуля — в соседний модуль
    const mi = course.modules.findIndex((m) => m.id === moduleId) + dir;
    const next = course.modules[mi];
    if (next) move(lessonId, next.id, dir > 0 ? (lessonsOf(next.id)[0]?.id ?? null) : null);
  };
  const shiftModule = (moduleId: string, dir: -1 | 1) => {
    const order = course.modules.map((m) => ({ id: m.id, lessons: lessonsOf(m.id).map((l) => l.id) }));
    const i = order.findIndex((m) => m.id === moduleId);
    const j = i + dir;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j]!, order[i]!];
    void run(() => courseApi.reorder(course.id, order));
  };

  const cardDirty =
    JSON.stringify(card) !==
    JSON.stringify({ code: course.code, slug: course.slug, titles: course.titles, summaries: course.summaries, direction: course.direction ?? "", level: course.level ?? "" });

  return (
    <>
      <AdminHeader label={!isTeacher && course.owner ? `${course.code} · ${course.owner}` : course.code} title={course.titles.ru || t("untitled")}>
        <CourseStatusMark status={course.list_status} />
        {isTeacher ? (
          (course.list_status === "draft" || course.list_status === "returned") && (
            <button
              type="button"
              disabled={busy}
              onClick={() => run(() => courseApi.submitReview(course.id), t("submitted"))}
              className="inline-flex h-11 items-center rounded bg-primary px-6 font-medium text-white hover:bg-primary-hover disabled:opacity-40"
            >
              {t("submitReview")}
            </button>
          )
        ) : (
          <>
            {course.list_status === "review" && (
              <button type="button" disabled={busy} onClick={() => setReturning(true)} className="inline-flex h-11 items-center rounded border border-line px-6 font-medium text-ink hover:border-ink disabled:opacity-40">
                {t("returnCourse")}
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(
                  () => (course.list_status === "published" ? courseApi.unpublish(course.id) : courseApi.publish(course.id)),
                  course.list_status === "published" ? t("unpublished") : t("published"),
                )
              }
              className="inline-flex h-11 items-center rounded border border-ink px-6 font-medium text-ink hover:bg-surface disabled:opacity-40"
            >
              {course.list_status === "published" ? t("unpublish") : t("publish")}
            </button>
          </>
        )}
      </AdminHeader>

      {course.list_status === "review" && (
        <div className="px-6 pt-6 md:px-12">
          <Notice kind="info">{isTeacher ? t("reviewTeacher", { date: reviewDate }) : t("reviewAdmin", { author: course.owner ?? "—", date: reviewDate })}</Notice>
        </div>
      )}
      {course.list_status === "returned" && (
        <div className="px-6 pt-6 md:px-12">
          <Notice kind="info">
            <p className="font-medium">{t("returnedTitle")}</p>
            {course.review_comment && <p className="whitespace-pre-line">{course.review_comment}</p>}
          </Notice>
        </div>
      )}

      {notice && (
        <div className="px-6 pt-6 md:px-12">
          <Notice kind={notice.kind}>
            {notice.text}
            {notice.items && (
              <ul className="mt-1 list-disc pl-6">
                {notice.items.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
          </Notice>
        </div>
      )}

      <div className="grid gap-12 px-6 py-6 md:px-12 xl:grid-cols-tree" aria-busy={busy || undefined}>
        {/* Дерево курса */}
        <nav aria-label={t("tree")} className="flex flex-col gap-4">
          <button
            type="button"
            onClick={() => setSelectedModule(null)}
            className={`rounded border px-4 py-2 text-left ${selectedModule === null ? "border-primary text-primary" : "border-line text-ink hover:border-ink"}`}
          >
            {t("card")}
          </button>
          {course.modules.map((m, mi) => (
            <section key={m.id} aria-label={m.titles.ru} className="rounded border border-line">
              <div
                className="flex items-center border-b border-line bg-surface"
                onDragOver={(e) => e.dataTransfer.types.includes(DRAG) && e.preventDefault()}
                onDrop={(e) => {
                  const lessonId = e.dataTransfer.getData(DRAG);
                  if (lessonId && !readOnly) move(lessonId, m.id, null);
                }}
              >
                <button
                  type="button"
                  onClick={() => setSelectedModule(m.id)}
                  className={`flex flex-1 items-baseline gap-2 px-4 py-2 text-left font-medium ${selectedModule === m.id ? "text-primary" : "text-ink"}`}
                >
                  <span className="font-mono text-code text-muted">{m.number}.</span>
                  {m.titles.ru || t("untitled")}
                </button>
                <button type="button" aria-label={t("moduleUp", { n: m.number })} disabled={mi === 0 || lock} onClick={() => shiftModule(m.id, -1)} className="flex h-11 w-6 items-center justify-center text-muted hover:text-ink disabled:opacity-30">
                  <ArrowUp aria-hidden="true" size={14} />
                </button>
                <button type="button" aria-label={t("moduleDown", { n: m.number })} disabled={mi === course.modules.length - 1 || lock} onClick={() => shiftModule(m.id, 1)} className="mr-2 flex h-11 w-6 items-center justify-center text-muted hover:text-ink disabled:opacity-30">
                  <ArrowDown aria-hidden="true" size={14} />
                </button>
              </div>
              <ol>
                {lessonsOf(m.id).map((l) => (
                  <li
                    key={l.id}
                    draggable={!readOnly}
                    onDragStart={(e) => !readOnly && e.dataTransfer.setData(DRAG, l.id)}
                    onDragOver={(e) => e.dataTransfer.types.includes(DRAG) && e.preventDefault()}
                    onDrop={(e) => {
                      e.stopPropagation();
                      const lessonId = e.dataTransfer.getData(DRAG);
                      if (lessonId && lessonId !== l.id && !readOnly) move(lessonId, m.id, l.id);
                    }}
                    className="group flex items-center gap-2 border-b border-line px-2 py-1 last:border-b-0"
                  >
                    <GripVertical aria-hidden="true" size={14} className="shrink-0 cursor-grab text-muted" />
                    <span className="w-6 font-mono text-code text-muted">{String(l.number).padStart(2, "0")}</span>
                    <Link href={`/admin/lessons/${l.id}`} className="min-w-0 flex-1 truncate text-code text-ink hover:text-primary">
                      {l.titles.ru || t("untitled")}
                    </Link>
                    <PublishDot status={l.status === "published" ? "published" : "draft"} />
                    <span className="flex opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
                      <button type="button" aria-label={t("up", { title: l.titles.ru })} disabled={lock} onClick={() => shift(l.id, m.id, -1)} className="flex h-11 w-6 items-center justify-center text-muted hover:text-ink">
                        <ArrowUp aria-hidden="true" size={14} />
                      </button>
                      <button type="button" aria-label={t("down", { title: l.titles.ru })} disabled={lock} onClick={() => shift(l.id, m.id, 1)} className="flex h-11 w-6 items-center justify-center text-muted hover:text-ink">
                        <ArrowDown aria-hidden="true" size={14} />
                      </button>
                      <button type="button" aria-label={t("deleteLessonLabel", { title: l.titles.ru })} disabled={lock} onClick={() => setConfirmDelete({ kind: "lesson", id: l.id, title: l.titles.ru })} className="flex h-11 w-6 items-center justify-center text-muted hover:text-danger">
                        <Trash2 aria-hidden="true" size={14} strokeWidth={1.5} />
                      </button>
                    </span>
                  </li>
                ))}
              </ol>
              <button type="button" disabled={lock} onClick={() => run(() => courseApi.addLesson(m.id, t("newLesson")))} className="flex h-11 w-full items-center gap-2 border-t border-line px-4 text-code text-primary hover:bg-surface">
                <Plus aria-hidden="true" size={14} /> {t("addLesson")}
              </button>
            </section>
          ))}
          <button type="button" disabled={lock} onClick={() => run(() => courseApi.addModule(course.id, { ru: t("newModule") }))} className="flex h-11 items-center gap-2 rounded border border-dashed border-line px-4 text-code text-primary hover:border-primary">
            <Plus aria-hidden="true" size={14} /> {t("addModule")}
          </button>

          {!isTeacher && (
            <section aria-label={t("labs")} className="rounded border border-line">
              <p className="flex items-center gap-2 border-b border-line bg-surface px-4 py-2 font-medium text-ink">
                <FlaskConical aria-hidden="true" size={16} strokeWidth={1.5} /> {t("labs")}
              </p>
              <ul>
                {course.labs.map((lab) => (
                  <li key={lab.id} className="border-b border-line px-4 py-2 last:border-b-0">
                    {/* Редактор лабораторных пока на демо-данных: адрес по курсу и номеру */}
                    <Link href={`/admin/labs/${course.slug}--${lab.number}`} className="text-code text-ink hover:text-primary">
                      <span className="font-mono text-muted">{t("labN", { n: lab.number })}</span> {lab.titles.ru}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <p className="text-code text-muted">{t("dragHint")}</p>
        </nav>

        {/* Карточка дисциплины или модуля */}
        <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-6 border-0 p-0">
          <h2 className="text-h4">{mod ? t("moduleCard", { n: mod.number }) : t("card")}</h2>
          {mod && moduleTitles ? (
            <>
              <LangTabs value={lang} onChange={setLang} missing={missing(moduleTitles)} />
              <Field
                label={t("moduleTitle")}
                value={moduleTitles[lang]}
                onChange={(v) => setModuleTitles({ ...moduleTitles, [lang]: v })}
                error={lang === "ru" && !moduleTitles.ru.trim() ? t("ruRequired") : undefined}
              />
              <div className="flex flex-wrap gap-4">
                <Button
                  onClick={() => run(() => courseApi.patchModule(mod.id, { titles: moduleTitles }), t("saved"))}
                  disabled={busy || !moduleTitles.ru.trim() || JSON.stringify(moduleTitles) === JSON.stringify(mod.titles)}
                >
                  <Save aria-hidden="true" size={16} strokeWidth={1.5} /> {t("save")}
                </Button>
                <button type="button" disabled={busy} onClick={() => setConfirmDelete({ kind: "module", id: mod.id, count: lessonsOf(mod.id).length })} className="inline-flex h-11 items-center gap-2 rounded border border-line px-4 text-danger hover:border-danger">
                  <Trash2 aria-hidden="true" size={16} strokeWidth={1.5} /> {t("deleteModule")}
                </button>
              </div>

              {/* Доступ (ТЗ общее, 3.1): ознакомление и контрольные задания модуля */}
              <div className="flex flex-col gap-1 border-t border-line pt-6">
                <Toggle
                  label={t("modulePreview")}
                  checked={mod.is_preview}
                  disabled={busy}
                  onChange={(v) => run(() => courseApi.patchModule(mod.id, { is_preview: v }), t("saved"))}
                />
                <p className="text-code text-muted">{t("modulePreviewHint")}</p>
              </div>
              <section aria-labelledby="module-tasks" className="flex flex-col gap-4 border-t border-line pt-6">
                <h3 id="module-tasks" className="flex items-center gap-2 font-sans text-base font-semibold">
                  <ClipboardCheck aria-hidden="true" size={16} strokeWidth={1.5} /> {t("tasks")}
                </h3>
                <p className="text-code text-muted">{t("tasksHint")}</p>
                {mod.tasks.length === 0 ? (
                  <p className="text-muted">{t("tasksEmpty")}</p>
                ) : (
                  <ul className="border-t border-line">
                    {mod.tasks.map((task) => (
                      <li key={task.id} className="flex items-center justify-between gap-4 border-b border-line py-2">
                        <span className="text-ink">{task.titles.ru || t("untitled")}</span>
                        <Link href={`/admin/tasks/${task.id}`} className="text-code text-primary hover:underline">
                          {t("editTask")}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      const task = await courseApi.addTask(mod.id, { ru: t("newTask", { n: mod.tasks.length + 1 }) });
                      router.push(`/admin/tasks/${task.id}`);
                    })
                  }
                  className="inline-flex h-11 items-center gap-2 self-start text-code text-primary"
                >
                  <Plus aria-hidden="true" size={14} /> {t("addTask")}
                </button>
              </section>
            </>
          ) : (
            <>
              <LangTabs value={lang} onChange={setLang} missing={missing(card.titles, card.summaries)} />
              <Field label={t("title")} value={card.titles[lang]} onChange={(v) => setCard({ ...card, titles: { ...card.titles, [lang]: v } })} error={lang === "ru" && !card.titles.ru.trim() ? t("ruRequired") : undefined} />
              <Area label={t("summary")} value={card.summaries[lang]} onChange={(v) => setCard({ ...card, summaries: { ...card.summaries, [lang]: v } })} rows={5} />
              <div className="grid gap-6 md:grid-cols-2">
                <Field label={t("code")} value={card.code} onChange={(v) => setCard({ ...card, code: v })} mono />
                <Field label={t("slug")} value={card.slug} onChange={(v) => setCard({ ...card, slug: v.toLowerCase().replace(/[^a-z0-9-]/g, "") })} mono hint={t("slugHint")} />
                <Select
                  label={t("direction")}
                  value={card.direction}
                  onChange={(v) => setCard({ ...card, direction: v })}
                  options={directions.map((d) => ({ value: d.slug, label: d.title }))}
                  empty={t("notChosen")}
                  error={fieldErrors.direction && !card.direction ? t("directionRequired") : undefined}
                />
                <Select
                  label={t("level")}
                  value={card.level}
                  onChange={(v) => setCard({ ...card, level: v as CourseLevel | "" })}
                  options={COURSE_LEVELS.map((l) => ({ value: l, label: t(`levels.${l}`) }))}
                  empty={t("notChosen")}
                  error={fieldErrors.level && !card.level ? t("levelRequired") : undefined}
                />
              </div>
              <div>
                <Button
                  onClick={() => run(() => courseApi.patch(course.id, { ...card, direction: card.direction || null, level: card.level || null }), t("saved"))} disabled={busy || !cardDirty || !card.titles.ru.trim()}>
                  <Save aria-hidden="true" size={16} strokeWidth={1.5} /> {t("save")}
                </Button>
              </div>
              {/* Обложка курса (09.12): превью 16:9, загрузка через окно вырезки */}
              <section aria-labelledby="course-cover" className="flex flex-col gap-4 border-t border-line pt-6">
                <h3 id="course-cover" className="font-sans text-base font-semibold">{t("cover")}</h3>
                {course.cover_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={`${course.cover_url}?w=800`} alt="" className="aspect-video w-full max-w-90 rounded border border-line object-cover" />
                ) : (
                  <div className="flex aspect-video w-full max-w-90 items-center justify-center rounded border border-dashed border-line px-4 text-center text-code text-muted">{t("coverEmpty")}</div>
                )}
                <p className="text-code text-muted">{t("coverHint")}</p>
                <div className="flex flex-wrap items-center gap-4">
                  <ImageUploadButton
                    kind="cover"
                    label={course.cover_url ? t("coverReplace") : t("coverUpload")}
                    code={course.code}
                    disabled={busy}
                    onUpload={async (blob) => {
                      const { cover_url } = await courseApi.setCover(course.id, blob);
                      setCourse((c) => (c ? { ...c, cover_url } : c));
                    }}
                  />
                  {course.cover_url && (
                    <button type="button" disabled={busy} onClick={() => setRemovingCover(true)} className="inline-flex h-11 items-center gap-2 rounded border border-line px-4 text-danger hover:border-danger disabled:opacity-40">
                      <Trash2 aria-hidden="true" size={16} strokeWidth={1.5} /> {t("coverDelete")}
                    </button>
                  )}
                </div>
              </section>
              {canDelete && (
                <div className="border-t border-line pt-6">
                  <button type="button" disabled={busy} onClick={() => setDeleting(true)} className="inline-flex h-11 items-center gap-2 rounded border border-line px-4 text-danger hover:border-danger disabled:opacity-40">
                    <Trash2 aria-hidden="true" size={16} strokeWidth={1.5} /> {t("deleteCourse")}
                  </button>
                </div>
              )}
              <div className="flex flex-col gap-1 border-t border-line pt-6">
                <Toggle
                  label={t("sequential")}
                  checked={course.sequential}
                  disabled={busy}
                  onChange={(v) => run(() => courseApi.patch(course.id, { sequential: v }), t("saved"))}
                />
                <p className="text-code text-muted">{t("sequentialHint")}</p>
              </div>
            </>
          )}
        </fieldset>
      </div>

      {deleting && (
        <ConfirmDialog
          title={t("deleteCourseTitle")}
          text={t("deleteCourseText", { title: course.titles.ru || course.code })}
          confirm={t("deleteCourse")}
          danger
          onConfirm={() => void removeCourse()}
          onCancel={() => setDeleting(false)}
        />
      )}

      {removingCover && (
        <ConfirmDialog
          title={t("coverDeleteTitle")}
          text={t("coverDeleteText")}
          confirm={t("coverDelete")}
          danger
          onConfirm={() => {
            setRemovingCover(false);
            void run(() => courseApi.removeCover(course.id), t("coverDeleted"));
          }}
          onCancel={() => setRemovingCover(false)}
        />
      )}

      {returning && (
        <CommentDialog
          title={t("returnTitle")}
          label={t("returnComment")}
          confirm={t("returnConfirm")}
          busy={busy}
          onConfirm={(comment) => {
            setReturning(false);
            void run(() => courseApi.returnCourse(course.id, comment), t("returned"));
          }}
          onCancel={() => setReturning(false)}
        />
      )}

      {confirmDelete && (
        <ConfirmDialog
          title={confirmDelete.kind === "module" ? t("deleteModuleTitle") : t("deleteLessonTitle")}
          text={confirmDelete.kind === "module" ? t("deleteModuleText", { count: confirmDelete.count ?? 0 }) : t("deleteLessonText", { title: confirmDelete.title ?? "" })}
          confirm={confirmDelete.kind === "module" ? t("deleteModule") : t("deleteLesson")}
          danger
          onConfirm={() => {
            const target = confirmDelete;
            setConfirmDelete(null);
            if (target.kind === "module") {
              setSelectedModule(null);
              void run(() => courseApi.deleteModule(target.id));
            } else {
              void run(() => courseApi.deleteLesson(target.id));
            }
          }}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </>
  );
}
