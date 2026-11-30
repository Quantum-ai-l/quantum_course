"use client";

import { Redo2, Save, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Notice } from "@/components/ui/Notice";
import { buildLesson, validate, type Block } from "@/lib/admin/blocks";
import { initialCourses, initialLessonDoc, STORE, type AdminCourse, type AdminLesson, type LessonDoc } from "@/lib/admin/courses";
import { useStored } from "@/lib/admin/useStored";
import { BlockEditor } from "./BlockEditor";
import { LessonPreview } from "./LessonPreview";
import { QuizEditor } from "./QuizEditor";
import { AdminHeader, Field, LangTabs, PublishDot, Toggle, type Lang } from "./ui";

type Tab = "content" | "quiz" | "settings";
type TermInfo = { slug: string; term: string; definition: string };

/**
 * Редактор занятия (ТЗ фронтенда, 5.7): вкладки «Содержимое» (блоки + предпросмотр),
 * «Тест», «Настройки»; языки ҚАЗ / РУС / ENG. «Сохранить» и Ctrl+S проверяют блоки;
 * несохранённые правки лежат черновиком в localStorage.
 */
export function LessonEditor({
  id,
  terms,
  calloutLabels,
}: {
  id: string;
  terms: Record<Lang, TermInfo[]>;
  calloutLabels: Record<Lang, Record<string, string>>;
}) {
  const t = useTranslations("admin.lesson");
  const [courses, setCourses, { ready }] = useStored<AdminCourse[]>(STORE.courses, initialCourses());
  const course = courses.find((c) => c.lessons.some((l) => l.id === id));
  const lesson = course?.lessons.find((l) => l.id === id);
  const fallback = useMemo(() => initialLessonDoc(id), [id]);
  const [saved, setSaved, savedState] = useStored<LessonDoc>(STORE.lesson(id), fallback);
  const [draft, setDraft, draftState] = useStored<LessonDoc | null>(STORE.lessonDraft(id), null);
  const [tab, setTab] = useState<Tab>("content");
  const [lang, setLang] = useState<Lang>("ru");
  const [past, setPast] = useState<Block[][]>([]);
  const [future, setFuture] = useState<Block[][]>([]);
  const [showErrors, setShowErrors] = useState(false);
  const [notice, setNotice] = useState<"saved" | "invalid" | null>(null);

  const doc = draft ?? saved;
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(saved);
  const blocks = doc.blocks[lang];
  const known = useMemo(() => new Set(terms.ru.map((x) => x.slug)), [terms]);
  const errors = useMemo(() => validate(blocks, known), [blocks, known]);
  const built = useMemo(() => buildLesson(blocks), [blocks]);
  const termMap = useMemo(() => Object.fromEntries(terms[lang].map((x) => [x.slug, x])), [terms, lang]);

  const editDoc = useCallback((fn: (d: LessonDoc) => LessonDoc) => setDraft((d) => fn(d ?? saved)), [setDraft, saved]);
  const setBlocks = (next: Block[]) => {
    setPast((p) => [...p.slice(-99), blocks]);
    setFuture([]);
    editDoc((d) => ({ ...d, blocks: { ...d.blocks, [lang]: next } }));
    setNotice(null);
  };
  const undo = () => {
    const prev = past[past.length - 1];
    if (!prev) return;
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [blocks, ...f]);
    editDoc((d) => ({ ...d, blocks: { ...d.blocks, [lang]: prev } }));
  };
  const redo = () => {
    const next = future[0];
    if (!next) return;
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, blocks]);
    editDoc((d) => ({ ...d, blocks: { ...d.blocks, [lang]: next } }));
  };

  const save = () => {
    // Проверяются все языки — как сервер при PUT /admin/lessons/{id}/blocks
    const invalid = (["kk", "ru", "en"] as const).some((l) => validate(doc.blocks[l], known).length > 0);
    setShowErrors(true);
    if (invalid) {
      setNotice("invalid");
      return;
    }
    setSaved(doc);
    setDraft(null);
    setNotice("saved");
  };

  // Ctrl+S — сохранить; Ctrl+Z / Ctrl+Shift+Z — отмена по блокам (вне текстовых полей)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      }
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (!typing && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Предупредить о несохранённых правках при уходе со страницы
  useEffect(() => {
    if (!dirty) return;
    const onLeave = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [dirty]);

  if (!ready || !savedState.ready || !draftState.ready) return null;
  if (!course || !lesson) return <p className="p-12 text-muted">{t("notFound")}</p>;

  const updateLesson = (patch: Partial<AdminLesson>) =>
    setCourses((list) => list.map((c) => (c.id === course.id ? { ...c, lessons: c.lessons.map((l) => (l.id === id ? { ...l, ...patch } : l)) } : c)));
  const missing = (["kk", "ru", "en"] as const).filter((l) => !lesson.title[l].trim() || doc.blocks[l].length === 0);

  return (
    <>
      <div className="px-6 pt-6 md:px-12">
        <Breadcrumbs
          label={t("breadcrumbs")}
          items={[
            { href: "/admin/disciplines", label: t("disciplines") },
            { href: `/admin/disciplines/${course.id}`, label: course.code },
            { label: t("lessonN", { n: lesson.number }) },
          ]}
        />
      </div>
      <AdminHeader title={lesson.title[lang] || lesson.title.ru || t("untitled")}>
        <PublishDot status={lesson.status} />
        {dirty && <span className="text-code text-muted">{t("unsaved")}</span>}
        <button
          type="button"
          onClick={() => updateLesson({ status: lesson.status === "published" ? "draft" : "published" })}
          disabled={lesson.status === "draft" && saved.blocks.ru.length === 0}
          title={lesson.status === "draft" && saved.blocks.ru.length === 0 ? t("publishNeedsRu") : undefined}
          className="inline-flex h-11 items-center rounded border border-ink px-6 font-medium text-ink hover:bg-surface disabled:opacity-40"
        >
          {lesson.status === "published" ? t("unpublish") : t("publish")}
        </button>
        <button type="button" onClick={save} className="inline-flex h-11 items-center gap-2 rounded bg-primary px-6 font-medium text-white hover:bg-primary-hover">
          <Save aria-hidden="true" size={16} strokeWidth={1.5} /> {t("save")}
        </button>
      </AdminHeader>

      <div className="flex flex-col gap-6 px-6 py-6 md:px-12">
        {notice === "saved" && <Notice kind="success">{t("savedNote")}</Notice>}
        {notice === "invalid" && <Notice kind="error">{t("invalidNote")}</Notice>}

        <div role="tablist" aria-label={t("sections")} className="flex gap-6 border-b border-line">
          {(["content", "quiz", "settings"] as const).map((k) => (
            <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px h-11 border-b-2 ${tab === k ? "border-primary font-medium text-primary" : "border-transparent text-muted hover:text-ink"}`}>
              {t(`tab.${k}`)}
            </button>
          ))}
        </div>

        {tab !== "settings" && <LangTabs value={lang} onChange={setLang} missing={missing} />}

        {tab === "content" && (
          <div className="grid gap-12 2xl:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-4">
              <div className="flex items-center gap-2">
                <button type="button" aria-label={t("undo")} title={t("undo")} onClick={undo} disabled={!past.length} className="flex h-11 w-11 items-center justify-center rounded hover:bg-surface disabled:opacity-30"><Undo2 aria-hidden="true" size={16} /></button>
                <button type="button" aria-label={t("redo")} title={t("redo")} onClick={redo} disabled={!future.length} className="flex h-11 w-11 items-center justify-center rounded hover:bg-surface disabled:opacity-30"><Redo2 aria-hidden="true" size={16} /></button>
                <span className="text-code text-muted">{t("editorHint")}</span>
              </div>
              <Field label={t("title")} value={lesson.title[lang]} onChange={(v) => updateLesson({ title: { ...lesson.title, [lang]: v } })} />
              {blocks.length === 0 && <p className="text-muted">{t("emptyBlocks")}</p>}
              <BlockEditor blocks={blocks} onChange={setBlocks} errors={showErrors ? errors : []} terms={terms[lang].map(({ slug, term }) => ({ slug, term }))} />
            </div>
            <section aria-label={t("preview")} className="min-w-0">
              <div className="sticky top-24 flex max-h-screen flex-col gap-4 overflow-y-auto rounded border border-line p-6">
                <p className="text-label uppercase text-muted">{t("preview")}</p>
                <h2 className="text-h2">{lesson.title[lang] || lesson.title.ru}</h2>
                {built.html ? <LessonPreview html={built.html} terms={termMap} calloutLabels={calloutLabels[lang]} /> : <p className="text-muted">{t("previewEmpty")}</p>}
              </div>
            </section>
          </div>
        )}

        {tab === "quiz" && (
          <div className="max-w-lesson">
            <QuizEditor questions={doc.quiz[lang]} onChange={(q) => editDoc((d) => ({ ...d, quiz: { ...d.quiz, [lang]: q } }))} />
          </div>
        )}

        {tab === "settings" && (
          <div className="grid max-w-lesson gap-6 md:grid-cols-2">
            <Field label={t("number")} value={String(lesson.number)} onChange={() => undefined} readOnly hint={t("numberHint")} mono />
            <Field label={t("slug")} value={lesson.slug} onChange={(v) => updateLesson({ slug: v.toLowerCase().replace(/[^a-z0-9-]/g, "") })} mono />
            <Field label={t("duration")} type="number" min={5} max={240} value={String(lesson.durationMin)} onChange={(v) => updateLesson({ durationMin: Number(v) || 0 })} />
            <label className="flex flex-col gap-1">
              <span className="text-label uppercase text-muted">{t("module")}</span>
              <select value={lesson.module} onChange={(e) => updateLesson({ module: e.target.value })} className="h-11 rounded border border-line bg-white px-4">
                {course.modules.map((m) => (
                  <option key={m.id} value={m.id}>{m.number}. {m.title.ru}</option>
                ))}
              </select>
            </label>
            <div className="md:col-span-2">
              <Field label={t("colab")} type="url" value={lesson.colabUrl} onChange={(v) => updateLesson({ colabUrl: v })} placeholder="https://colab.research.google.com/…" />
            </div>
            <Toggle label={t("isPreview")} checked={lesson.isPreview} onChange={(v) => updateLesson({ isPreview: v })} />
          </div>
        )}
      </div>
    </>
  );
}
