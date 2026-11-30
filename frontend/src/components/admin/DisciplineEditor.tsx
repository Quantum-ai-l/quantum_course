"use client";

import { ArrowDown, ArrowUp, FlaskConical, GripVertical, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Notice } from "@/components/ui/Notice";
import { Link } from "@/i18n/routing";
import {
  initialCourses,
  lessonKey,
  missingLangs,
  publishProblems,
  renumber,
  STORE,
  type AdminCourse,
  type AdminLesson,
} from "@/lib/admin/courses";
import { useStored } from "@/lib/admin/useStored";
import { AdminHeader, Area, ConfirmDialog, Field, LangTabs, PublishDot, type Lang } from "./ui";

const DRAG = "application/x-qq-lesson";

/**
 * Редактор дисциплины (ТЗ фронтенда, 5.7): слева дерево модулей и занятий с перетаскиванием
 * (и кнопками вверх/вниз для клавиатуры), справа карточка дисциплины или модуля с вкладками языков.
 */
export function DisciplineEditor({ id }: { id: string }) {
  const t = useTranslations("admin.course");
  const [courses, setCourses, { ready }] = useStored<AdminCourse[]>(STORE.courses, initialCourses());
  const [lang, setLang] = useState<Lang>("ru");
  const [selectedModule, setSelectedModule] = useState<string | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const course = courses.find((c) => c.id === id);
  if (!ready) return null;
  if (!course) return <p className="p-12 text-muted">{t("notFound")}</p>;

  const update = (fn: (c: AdminCourse) => AdminCourse) => setCourses((list) => list.map((c) => (c.id === id ? fn(c) : c)));
  const lessonsOf = (moduleId: string) => course.lessons.filter((l) => l.module === moduleId).sort((a, b) => a.number - b.number);
  const mod = course.modules.find((m) => m.id === selectedModule) ?? null;

  /** Переставить занятие: в модуль `moduleId` перед занятием `beforeId` (или в конец). */
  const moveLesson = (lessonId: string, moduleId: string, beforeId: string | null) =>
    update((c) => {
      const lesson = c.lessons.find((l) => l.id === lessonId);
      if (!lesson) return c;
      const others = c.lessons.filter((l) => l.id !== lessonId);
      const target = others.filter((l) => l.module === moduleId).sort((a, b) => a.number - b.number);
      const idx = beforeId ? target.findIndex((l) => l.id === beforeId) : target.length;
      target.splice(idx < 0 ? target.length : idx, 0, { ...lesson, module: moduleId });
      const renum = target.map((l, i) => ({ ...l, number: i }));
      return renumber({ ...c, lessons: [...others.filter((l) => l.module !== moduleId), ...renum] });
    });

  const shift = (lesson: AdminLesson, dir: -1 | 1) => {
    const list = lessonsOf(lesson.module);
    const i = list.findIndex((l) => l.id === lesson.id);
    const j = i + dir;
    if (j < 0 || j >= list.length) {
      // за край модуля — в соседний модуль
      const mi = course.modules.findIndex((m) => m.id === lesson.module) + dir;
      const next = course.modules[mi];
      if (next) moveLesson(lesson.id, next.id, dir > 0 ? (lessonsOf(next.id)[0]?.id ?? null) : null);
      return;
    }
    moveLesson(lesson.id, lesson.module, dir > 0 ? (list[j + 1]?.id ?? null) : list[j]!.id);
  };

  const addLesson = (moduleId: string) => {
    const slug = `new-${Date.now().toString(36)}`;
    update((c) =>
      renumber({
        ...c,
        lessons: [
          ...c.lessons,
          { id: lessonKey(c.id, slug), module: moduleId, number: 999, slug, title: { ru: t("newLesson"), kk: "", en: "" }, durationMin: 30, colabUrl: "", isPreview: false, status: "draft" },
        ],
      }),
    );
  };

  const addModule = () =>
    update((c) => renumber({ ...c, modules: [...c.modules, { id: `${c.id}-m${Date.now().toString(36)}`, number: 999, title: { ru: t("newModule"), kk: "", en: "" } }] }));

  const deleteModule = (moduleId: string) => {
    update((c) => renumber({ ...c, modules: c.modules.filter((m) => m.id !== moduleId), lessons: c.lessons.filter((l) => l.module !== moduleId) }));
    setSelectedModule(null);
  };

  const togglePublish = () => {
    if (course.status === "published") return update((c) => ({ ...c, status: "draft" }));
    const p = publishProblems(course);
    setProblems(p);
    if (p.length === 0) update((c) => ({ ...c, status: "published" }));
  };

  return (
    <>
      <AdminHeader label={course.code} title={course.title.ru || t("untitled")}>
        <PublishDot status={course.status} />
        <button type="button" onClick={togglePublish} className="inline-flex h-11 items-center rounded border border-ink px-6 font-medium text-ink hover:bg-surface">
          {course.status === "published" ? t("unpublish") : t("publish")}
        </button>
      </AdminHeader>

      {problems.length > 0 && (
        <div className="px-6 pt-6 md:px-12">
          <Notice kind="error">{problems.map((p) => t(`problem.${p}`)).join(" ")}</Notice>
        </div>
      )}

      <div className="grid gap-12 px-6 py-6 md:px-12 xl:grid-cols-tree">
        {/* Дерево курса */}
        <nav aria-label={t("tree")} className="flex flex-col gap-4">
          <button
            type="button"
            onClick={() => setSelectedModule(null)}
            className={`rounded border px-4 py-2 text-left ${selectedModule === null ? "border-primary text-primary" : "border-line text-ink hover:border-ink"}`}
          >
            {t("card")}
          </button>
          {course.modules.map((m) => (
            <section key={m.id} aria-label={m.title.ru} className="rounded border border-line">
              <button
                type="button"
                onClick={() => setSelectedModule(m.id)}
                onDragOver={(e) => e.dataTransfer.types.includes(DRAG) && e.preventDefault()}
                onDrop={(e) => {
                  const lessonId = e.dataTransfer.getData(DRAG);
                  if (lessonId) moveLesson(lessonId, m.id, null);
                }}
                className={`flex w-full items-baseline gap-2 border-b border-line bg-surface px-4 py-2 text-left font-medium ${selectedModule === m.id ? "text-primary" : "text-ink"}`}
              >
                <span className="font-mono text-code text-muted">{m.number}.</span>
                {m.title.ru || t("untitled")}
              </button>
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
                      if (lessonId && lessonId !== l.id) moveLesson(lessonId, m.id, l.id);
                    }}
                    className="group flex items-center gap-2 border-b border-line px-2 py-1 last:border-b-0"
                  >
                    <GripVertical aria-hidden="true" size={14} className="shrink-0 cursor-grab text-muted" />
                    <span className="w-6 font-mono text-code text-muted">{String(l.number).padStart(2, "0")}</span>
                    <Link href={`/admin/lessons/${l.id}`} className="min-w-0 flex-1 truncate text-code text-ink hover:text-primary">
                      {l.title.ru || t("untitled")}
                    </Link>
                    <PublishDot status={l.status} />
                    <span className="flex opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
                      <button type="button" aria-label={t("up", { title: l.title.ru })} onClick={() => shift(l, -1)} className="flex h-11 w-6 items-center justify-center text-muted hover:text-ink">
                        <ArrowUp aria-hidden="true" size={14} />
                      </button>
                      <button type="button" aria-label={t("down", { title: l.title.ru })} onClick={() => shift(l, 1)} className="flex h-11 w-6 items-center justify-center text-muted hover:text-ink">
                        <ArrowDown aria-hidden="true" size={14} />
                      </button>
                    </span>
                  </li>
                ))}
              </ol>
              <button type="button" onClick={() => addLesson(m.id)} className="flex h-11 w-full items-center gap-2 border-t border-line px-4 text-code text-primary hover:bg-surface">
                <Plus aria-hidden="true" size={14} /> {t("addLesson")}
              </button>
            </section>
          ))}
          <button type="button" onClick={addModule} className="flex h-11 items-center gap-2 rounded border border-dashed border-line px-4 text-code text-primary hover:border-primary">
            <Plus aria-hidden="true" size={14} /> {t("addModule")}
          </button>

          <section aria-label={t("labs")} className="rounded border border-line">
            <p className="flex items-center gap-2 border-b border-line bg-surface px-4 py-2 font-medium text-ink">
              <FlaskConical aria-hidden="true" size={16} strokeWidth={1.5} /> {t("labs")}
            </p>
            <ul>
              {course.labs.map((lab) => (
                <li key={lab.id} className="border-b border-line px-4 py-2 last:border-b-0">
                  <Link href={`/admin/labs/${lab.id}`} className="text-code text-ink hover:text-primary">
                    <span className="font-mono text-muted">{t("labN", { n: lab.number })}</span> {lab.title.ru}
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
          <LangTabs value={lang} onChange={setLang} missing={mod ? missingLangs(mod.title) : missingLangs(course.title, course.summary)} />
          {mod ? (
            <>
              <Field
                label={t("moduleTitle")}
                value={mod.title[lang]}
                onChange={(v) => update((c) => ({ ...c, modules: c.modules.map((m) => (m.id === mod.id ? { ...m, title: { ...m.title, [lang]: v } } : m)) }))}
                error={lang === "ru" && !mod.title.ru.trim() ? t("ruRequired") : undefined}
              />
              <button type="button" onClick={() => setConfirmDelete(mod.id)} className="inline-flex h-11 items-center gap-2 self-start rounded border border-line px-4 text-danger hover:border-danger">
                <Trash2 aria-hidden="true" size={16} strokeWidth={1.5} /> {t("deleteModule")}
              </button>
            </>
          ) : (
            <>
              <Field
                label={t("title")}
                value={course.title[lang]}
                onChange={(v) => update((c) => ({ ...c, title: { ...c.title, [lang]: v } }))}
                error={lang === "ru" && !course.title.ru.trim() ? t("ruRequired") : undefined}
              />
              <Area label={t("summary")} value={course.summary[lang]} onChange={(v) => update((c) => ({ ...c, summary: { ...c.summary, [lang]: v } }))} rows={5} />
              <div className="grid gap-6 md:grid-cols-2">
                <Field label={t("code")} value={course.code} onChange={(v) => update((c) => ({ ...c, code: v }))} mono />
                <Field label={t("slug")} value={course.slug} onChange={(v) => update((c) => ({ ...c, slug: v.toLowerCase().replace(/[^a-z0-9-]/g, "") }))} mono hint={t("slugHint")} />
                <Field label={t("credits")} type="number" min={1} max={30} value={String(course.credits)} onChange={(v) => update((c) => ({ ...c, credits: Number(v) || 0 }))} />
                <Field label={t("semester")} type="number" min={1} max={12} value={String(course.semester)} onChange={(v) => update((c) => ({ ...c, semester: Number(v) || 0 }))} />
              </div>
            </>
          )}
          <p className="text-code text-muted">{t("autosave")}</p>
        </section>
      </div>

      {confirmDelete && (
        <ConfirmDialog
          title={t("deleteModuleTitle")}
          text={t("deleteModuleText", { count: lessonsOf(confirmDelete).length })}
          confirm={t("deleteModule")}
          danger
          onConfirm={() => {
            deleteModule(confirmDelete);
            setConfirmDelete(null);
          }}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </>
  );
}
