"use client";

import { ArrowDown, ArrowUp, ClipboardCheck, FlaskConical, GripVertical, Plus, Save, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { Link, useRouter } from "@/i18n/routing";
import { ApiError } from "@/lib/api";
import { courseApi, type CourseStructure, type Texts } from "@/lib/admin/courseApi";
import { AdminHeader, Area, ConfirmDialog, Field, LangTabs, PublishDot, Toggle, type Lang } from "./ui";

const DRAG = "application/x-qq-lesson";
const missing = (...fields: Texts[]) => (["kk", "ru", "en"] as const).filter((l) => fields.some((f) => !f[l].trim()));

type Card = { code: string; slug: string; credits: number; semester: number; titles: Texts; summaries: Texts };

/**
 * Редактор дисциплины (ТЗ фронтенда, 5.7) на API: дерево модулей и занятий (перетаскивание
 * и кнопки вверх/вниз → POST /reorder), карточка курса и модуля с вкладками языков,
 * публикация с проверкой русских текстов на сервере.
 */
export function DisciplineEditor({ id }: { id: string }) {
  const t = useTranslations("admin.course");
  const router = useRouter();
  const [course, setCourse] = useState<CourseStructure | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lang, setLang] = useState<Lang>("ru");
  const [selectedModule, setSelectedModule] = useState<string | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const [moduleTitles, setModuleTitles] = useState<Texts | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{ kind: "module" | "lesson"; id: string; count?: number; title?: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const c = await courseApi.get(id);
      setCourse(c);
      setCard({ code: c.code, slug: c.slug, credits: c.credits ?? 5, semester: c.semester ?? 1, titles: c.titles, summaries: c.summaries });
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof ApiError ? e.code : e instanceof Error ? e.message : "NETWORK_ERROR");
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const mod = course?.modules.find((m) => m.id === selectedModule) ?? null;
  useEffect(() => setModuleTitles(mod ? { ...mod.titles } : null), [mod]);

  /** Действие с сервером: занятость, ошибка по коду, перезагрузка структуры. */
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
      await load();
      if (ok) setNotice({ kind: "success", text: ok });
    } catch (e) {
      const code = e instanceof ApiError ? e.code : "NETWORK_ERROR";
      const details = e instanceof ApiError && code === "PUBLISH_MISSING_RU" ? [...new Set(e.errors.map((x) => t(`problem.${x.code}`)))].join(" ") : "";
      setNotice({ kind: "error", text: details || t("actionError", { code }) });
    } finally {
      setBusy(false);
    }
  };

  if (loadError) return <p className="p-12 text-danger">{t("loadError", { code: loadError })}</p>;
  if (!course || !card) return <p className="p-12 text-muted">{t("loading")}</p>;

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
    JSON.stringify({ code: course.code, slug: course.slug, credits: course.credits ?? 5, semester: course.semester ?? 1, titles: course.titles, summaries: course.summaries });

  return (
    <>
      <AdminHeader label={course.code} title={course.titles.ru || t("untitled")}>
        <PublishDot status={course.status === "published" ? "published" : "draft"} />
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            run(
              () => (course.status === "published" ? courseApi.unpublish(course.id) : courseApi.publish(course.id)),
              course.status === "published" ? t("unpublished") : t("published"),
            )
          }
          className="inline-flex h-11 items-center rounded border border-ink px-6 font-medium text-ink hover:bg-surface disabled:opacity-40"
        >
          {course.status === "published" ? t("unpublish") : t("publish")}
        </button>
      </AdminHeader>

      {notice && (
        <div className="px-6 pt-6 md:px-12">
          <Notice kind={notice.kind}>{notice.text}</Notice>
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
                  if (lessonId) move(lessonId, m.id, null);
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
                <button type="button" aria-label={t("moduleUp", { n: m.number })} disabled={mi === 0 || busy} onClick={() => shiftModule(m.id, -1)} className="flex h-11 w-6 items-center justify-center text-muted hover:text-ink disabled:opacity-30">
                  <ArrowUp aria-hidden="true" size={14} />
                </button>
                <button type="button" aria-label={t("moduleDown", { n: m.number })} disabled={mi === course.modules.length - 1 || busy} onClick={() => shiftModule(m.id, 1)} className="mr-2 flex h-11 w-6 items-center justify-center text-muted hover:text-ink disabled:opacity-30">
                  <ArrowDown aria-hidden="true" size={14} />
                </button>
              </div>
              <ol>
                {lessonsOf(m.id).map((l) => (
                  <li
                    key={l.id}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData(DRAG, l.id)}
                    onDragOver={(e) => e.dataTransfer.types.includes(DRAG) && e.preventDefault()}
                    onDrop={(e) => {
                      e.stopPropagation();
                      const lessonId = e.dataTransfer.getData(DRAG);
                      if (lessonId && lessonId !== l.id) move(lessonId, m.id, l.id);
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
                      <button type="button" aria-label={t("up", { title: l.titles.ru })} disabled={busy} onClick={() => shift(l.id, m.id, -1)} className="flex h-11 w-6 items-center justify-center text-muted hover:text-ink">
                        <ArrowUp aria-hidden="true" size={14} />
                      </button>
                      <button type="button" aria-label={t("down", { title: l.titles.ru })} disabled={busy} onClick={() => shift(l.id, m.id, 1)} className="flex h-11 w-6 items-center justify-center text-muted hover:text-ink">
                        <ArrowDown aria-hidden="true" size={14} />
                      </button>
                      <button type="button" aria-label={t("deleteLessonLabel", { title: l.titles.ru })} disabled={busy} onClick={() => setConfirmDelete({ kind: "lesson", id: l.id, title: l.titles.ru })} className="flex h-11 w-6 items-center justify-center text-muted hover:text-danger">
                        <Trash2 aria-hidden="true" size={14} strokeWidth={1.5} />
                      </button>
                    </span>
                  </li>
                ))}
              </ol>
              <button type="button" disabled={busy} onClick={() => run(() => courseApi.addLesson(m.id, t("newLesson")))} className="flex h-11 w-full items-center gap-2 border-t border-line px-4 text-code text-primary hover:bg-surface">
                <Plus aria-hidden="true" size={14} /> {t("addLesson")}
              </button>
            </section>
          ))}
          <button type="button" disabled={busy} onClick={() => run(() => courseApi.addModule(course.id, { ru: t("newModule") }))} className="flex h-11 items-center gap-2 rounded border border-dashed border-line px-4 text-code text-primary hover:border-primary">
            <Plus aria-hidden="true" size={14} /> {t("addModule")}
          </button>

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
          <p className="text-code text-muted">{t("dragHint")}</p>
        </nav>

        {/* Карточка дисциплины или модуля */}
        <section className="flex min-w-0 flex-col gap-6">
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
                <Field label={t("credits")} type="number" min={1} max={30} value={String(card.credits)} onChange={(v) => setCard({ ...card, credits: Number(v) || 0 })} />
                <Field label={t("semester")} type="number" min={1} max={12} value={String(card.semester)} onChange={(v) => setCard({ ...card, semester: Number(v) || 0 })} />
              </div>
              <div>
                <Button onClick={() => run(() => courseApi.patch(course.id, card), t("saved"))} disabled={busy || !cardDirty || !card.titles.ru.trim()}>
                  <Save aria-hidden="true" size={16} strokeWidth={1.5} /> {t("save")}
                </Button>
              </div>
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
        </section>
      </div>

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
