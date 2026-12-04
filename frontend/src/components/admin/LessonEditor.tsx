"use client";

import { Redo2, Save, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Notice } from "@/components/ui/Notice";
import { api, ApiError } from "@/lib/api";
import { blockId, buildLesson, fileIdOf, validate, type Block, type BlockError } from "@/lib/admin/blocks";
import { initialLessonDoc, STORE, type LessonDoc } from "@/lib/admin/courses";
import type { CircuitDef } from "@/lib/demo";
import { useStored } from "@/lib/admin/useStored";
import type { Texts } from "@/lib/admin/courseApi";
import { BlockEditor } from "./BlockEditor";
import { LessonPreview } from "./LessonPreview";
import { QuizEditor, quizInvalid, quizMissing, type QuizDraftQuestion } from "./QuizEditor";
import { AdminHeader, Field, LangTabs, PublishDot, Toggle, type Lang } from "./ui";

type Tab = "content" | "quiz" | "settings";
type TermInfo = { slug: string; term: string; definition: string };
type ApiBlock = {
  type: Block["type"];
  text?: string | null;
  level?: 2 | 3 | null;
  anchor?: string | null;
  ordered?: boolean | null;
  kind?: "goals" | "analogy" | "note" | "try" | "remember" | null;
  tex?: string | null;
  qiskit?: string | null;
  pennylane?: string | null;
  alt?: string | null;
  caption?: string | null;
  circuit_id?: string | null;
  file_id?: string | null;
};
type ApiCircuit = { id: string; title: string; definition: CircuitDef };
/** Название и настройки занятия; is_control — отметка теста «контрольный» (сохраняется с тестом). */
type Meta = { titles: Record<Lang, string>; slug: string; duration_min: number; colab_url: string; is_control: boolean };
type CourseInfo = { id: string; code: string; slug: string; modules: { id: string; number: number; title: string }[] };
type BlocksResponse = {
  lesson: {
    id: string;
    number: number;
    slug: string;
    titles: Partial<Record<Lang, string>>;
    duration_min: number | null;
    colab_url: string | null;
    status: "draft" | "published" | "archived";
    module_id: string;
  };
  discipline: CourseInfo;
  blocks: ApiBlock[];
  circuits: ApiCircuit[];
};
const LANG_LIST: Lang[] = ["kk", "ru", "en"];
type QuizResponse = { id: string | null; pass_ratio: number; is_control: boolean; questions: (Omit<QuizDraftQuestion, "options"> & { options: { id: string; texts: Texts }[] })[] };
const quizFromApi = (r: QuizResponse): QuizDraftQuestion[] => r.questions.map((q) => ({ ...q, options: q.options.map((o) => ({ ...o })) }));

/** Блок API → блок редактора (и обратно): поля те же, имена как в lesson_blocks. */
function fromApi(b: ApiBlock): Block {
  const id = blockId();
  switch (b.type) {
    case "heading": return { id, type: "heading", level: b.level ?? 2, text: b.text ?? "", anchor: b.anchor ?? "" };
    case "paragraph": return { id, type: "paragraph", text: b.text ?? "" };
    case "list": return { id, type: "list", ordered: Boolean(b.ordered), text: b.text ?? "" };
    case "callout": return { id, type: "callout", kind: b.kind ?? "note", text: b.text ?? "" };
    case "formula": return { id, type: "formula", tex: b.tex ?? "" };
    case "code": return { id, type: "code", qiskit: b.qiskit ?? "", pennylane: b.pennylane ?? "" };
    case "figure": return { id, type: "figure", src: b.file_id ? `/api/v1/files/${b.file_id}` : "", alt: b.alt ?? "", caption: b.caption ?? "" };
    case "circuit": return { id, type: "circuit", circuitId: b.circuit_id ?? "" };
  }
}
function toApi(b: Block): ApiBlock {
  switch (b.type) {
    case "heading": return { type: b.type, level: b.level, text: b.text, anchor: b.anchor || null };
    case "paragraph": return { type: b.type, text: b.text };
    case "list": return { type: b.type, ordered: b.ordered, text: b.text };
    case "callout": return { type: b.type, kind: b.kind, text: b.text };
    case "formula": return { type: b.type, tex: b.tex };
    case "code": return { type: b.type, qiskit: b.qiskit, pennylane: b.pennylane };
    case "figure": return { type: b.type, file_id: fileIdOf(b.src), alt: b.alt, caption: b.caption };
    case "circuit": return { type: b.type, circuit_id: b.circuitId };
  }
}
/** Сравнение наборов блоков без учёта id (id выдаются при загрузке заново). */
const same = (a: Block[], b: Block[]) => JSON.stringify(a.map(toApi)) === JSON.stringify(b.map(toApi));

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
  const fallback = useMemo(() => initialLessonDoc(id), [id]);
  const [draft, setDraft, draftState] = useStored<LessonDoc | null>(STORE.lessonDraft(id), null);
  const [remote, setRemote] = useState<{
    uuid: string;
    blocks: Record<Lang, Block[]>;
    quiz: QuizDraftQuestion[];
    passRatio: number;
    circuits: ApiCircuit[];
    meta: Meta;
    course: CourseInfo;
    number: number;
    status: "draft" | "published" | "archived";
    moduleId: string;
  } | null>(null);
  // Название и настройки занятия: правка до «Сохранить», затем PATCH /admin/lessons/{id}
  const [meta, setMeta] = useState<Meta | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<Record<Lang, BlockError[]>>({ kk: [], ru: [], en: [] });
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<Tab>("content");
  const [lang, setLang] = useState<Lang>("ru");
  const [past, setPast] = useState<Block[][]>([]);
  const [future, setFuture] = useState<Block[][]>([]);
  const [showErrors, setShowErrors] = useState(false);
  const [notice, setNotice] = useState<"saved" | "invalid" | "failed" | "needRuTitle" | "slugTaken" | null>(null);

  // Блоки всех языков — из API (GET /admin/lessons/{id}/blocks)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let uuid = id;
        if (id.includes("--")) {
          const [discipline, slug] = id.split("--");
          uuid = (await api<{ id: string }>(`/admin/lessons/lookup?discipline=${encodeURIComponent(discipline!)}&slug=${encodeURIComponent(slug!)}`)).id;
        }
        const [res, quizRes] = await Promise.all([
          Promise.all(LANG_LIST.map((l) => api<BlocksResponse>(`/admin/lessons/${uuid}/blocks?locale=${l}`))),
          api<QuizResponse>(`/admin/lessons/${uuid}/quiz`),
        ]);
        if (cancelled) return;
        const l = res[0]!.lesson;
        const serverMeta: Meta = {
          titles: { kk: l.titles.kk ?? "", ru: l.titles.ru ?? "", en: l.titles.en ?? "" },
          slug: l.slug,
          duration_min: l.duration_min ?? 30,
          colab_url: l.colab_url ?? "",
          is_control: quizRes.is_control,
        };
        setRemote({
          uuid,
          blocks: { kk: res[0]!.blocks.map(fromApi), ru: res[1]!.blocks.map(fromApi), en: res[2]!.blocks.map(fromApi) },
          quiz: quizFromApi(quizRes),
          passRatio: quizRes.pass_ratio,
          circuits: res[0]!.circuits,
          meta: serverMeta,
          course: res[0]!.discipline,
          number: l.number,
          status: l.status,
          moduleId: l.module_id,
        });
        setMeta(serverMeta);
      } catch (e) {
        if (!cancelled) setLoadError(e instanceof ApiError ? e.code : "NETWORK_ERROR");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Правки, сделанные до подключения API, лежат в браузере под адресом «курс--slug»:
  // черновик, «сохранённые» блоки и названия в структуре курса. Переносим их в черновик
  // этого занятия (как бы ни был открыт редактор — по slug или по id), один раз.
  const migrated = useRef(false);
  useEffect(() => {
    if (!remote || !draftState.ready || migrated.current) return;
    migrated.current = true;
    const legacyKey = `${remote.course.slug}--${remote.meta.slug}`;
    try {
      let next: LessonDoc | null = draft;
      const oldDraftRaw = legacyKey !== id ? localStorage.getItem(STORE.lessonDraft(legacyKey)) : null;
      if (oldDraftRaw && !next) next = JSON.parse(oldDraftRaw) as LessonDoc;
      const oldSavedRaw = localStorage.getItem(STORE.lesson(legacyKey));
      const oldSaved = oldSavedRaw ? (JSON.parse(oldSavedRaw) as Partial<LessonDoc>) : null;
      if (oldSaved?.blocks && !next) {
        const merged = { ...remote.blocks };
        let changed = false;
        for (const l of LANG_LIST) {
          const old = oldSaved.blocks[l];
          if (old && old.length && !same(old, remote.blocks[l])) {
            merged[l] = old;
            changed = true;
          }
        }
        if (changed) next = { blocks: merged, quiz: remote.quiz };
      }
      if (next && next !== draft) setDraft(next);
      if (oldDraftRaw) localStorage.removeItem(STORE.lessonDraft(legacyKey));
      if (oldSaved?.blocks) localStorage.removeItem(STORE.lesson(legacyKey));

      const coursesRaw = localStorage.getItem(STORE.courses);
      const courses = coursesRaw ? (JSON.parse(coursesRaw) as { lessons: { id: string; title: Record<Lang, string> }[] }[]) : [];
      const legacyLesson = courses.flatMap((c) => c.lessons).find((l) => l.id === legacyKey);
      if (legacyLesson) {
        setMeta((m) => {
          if (!m) return m;
          const titles = { ...m.titles };
          for (const l of LANG_LIST) if (!titles[l].trim() && legacyLesson.title[l]?.trim()) titles[l] = legacyLesson.title[l];
          return { ...m, titles };
        });
      }
    } catch {
      // нечего переносить
    }
  }, [remote, draftState.ready, draft, id, setDraft]);

  const saved: LessonDoc = useMemo(() => ({ blocks: remote?.blocks ?? fallback.blocks, quiz: remote?.quiz ?? [] }), [remote, fallback]);
  // в черновике из браузера мог остаться тест старого вида (вопросы по языкам) — тогда берём с сервера
  const doc: LessonDoc = draft ? { ...draft, quiz: Array.isArray(draft.quiz) ? draft.quiz : saved.quiz } : saved;
  const quizDirty = JSON.stringify(doc.quiz) !== JSON.stringify(saved.quiz);
  const metaDirty = Boolean(meta && remote && JSON.stringify(meta) !== JSON.stringify(remote.meta));
  const dirty = metaDirty || (draft !== null && (LANG_LIST.some((l) => !same(draft.blocks[l], saved.blocks[l])) || quizDirty));
  const blocks = doc.blocks[lang];
  const known = useMemo(() => new Set(terms.ru.map((x) => x.slug)), [terms]);
  const errors = useMemo(() => [...validate(blocks, known), ...serverErrors[lang]], [blocks, known, serverErrors, lang]);
  const built = useMemo(() => buildLesson(blocks), [blocks]);
  const termMap = useMemo(() => Object.fromEntries(terms[lang].map((x) => [x.slug, x])), [terms, lang]);
  const circuitMap = useMemo(() => Object.fromEntries((remote?.circuits ?? []).map((c) => [c.id, c])), [remote]);

  const editDoc = useCallback(
    (fn: (d: LessonDoc) => LessonDoc) => setDraft((d) => fn(d ? { ...d, quiz: Array.isArray(d.quiz) ? d.quiz : saved.quiz } : saved)),
    [setDraft, saved],
  );
  const setBlocks = (next: Block[]) => {
    setPast((p) => [...p.slice(-99), blocks]);
    setFuture([]);
    editDoc((d) => ({ ...d, blocks: { ...d.blocks, [lang]: next } }));
    setServerErrors((e) => ({ ...e, [lang]: [] }));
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

  /** «Сохранить»: изменённые языки уходят PUT /admin/lessons/{id}/blocks; сервер пересобирает занятие. */
  const save = async () => {
    if (!remote || saving) return;
    setShowErrors(true);
    const invalid = LANG_LIST.some((l) => validate(doc.blocks[l], known).length > 0) || quizInvalid(doc.quiz);
    if (invalid) {
      setNotice("invalid");
      return;
    }
    if (meta && !meta.titles.ru.trim()) {
      setNotice("needRuTitle");
      return;
    }
    setSaving(true);
    let nextMeta = remote.meta;
    const controlDirty = Boolean(meta && meta.is_control !== remote.meta.is_control);
    if (meta && metaDirty) {
      try {
        // is_control уходит с тестом (PUT /quiz), а не с настройками занятия
        const lessonMeta: Partial<Meta> = { ...meta };
        delete lessonMeta.is_control;
        await api(`/admin/lessons/${remote.uuid}`, { method: "PATCH", body: lessonMeta });
        nextMeta = { ...meta, is_control: remote.meta.is_control };
      } catch (e) {
        setSaving(false);
        setNotice(e instanceof ApiError && e.code === "SLUG_TAKEN" ? "slugTaken" : "failed");
        return;
      }
    }
    const nextBlocks = { ...remote.blocks };
    const nextErrors: Record<Lang, BlockError[]> = { kk: [], ru: [], en: [] };
    let failed = false;
    for (const l of LANG_LIST) {
      if (same(doc.blocks[l], remote.blocks[l])) continue;
      try {
        await api(`/admin/lessons/${remote.uuid}/blocks?locale=${l}`, { method: "PUT", body: { blocks: doc.blocks[l].map(toApi) } });
        nextBlocks[l] = doc.blocks[l];
      } catch (e) {
        failed = true;
        // 422: ошибки с номером блока → к блоку редактора
        if (e instanceof ApiError && e.status === 422) {
          nextErrors[l] = e.errors.flatMap((err) => {
            const index = Number(err.field.split(".")[1]);
            const block = doc.blocks[l][index];
            return block ? [{ id: block.id, code: err.code as BlockError["code"], detail: err.message }] : [];
          });
        }
      }
    }
    let nextQuiz = remote.quiz;
    if (quizDirty || controlDirty) {
      try {
        const isControl = meta?.is_control ?? remote.meta.is_control;
        const r = await api<QuizResponse>(`/admin/lessons/${remote.uuid}/quiz`, {
          method: "PUT",
          body: { pass_ratio: remote.passRatio, is_control: isControl, questions: doc.quiz },
        });
        nextQuiz = quizFromApi(r);
        // теста ещё нет (нет вопросов) — отметка применится, когда появятся вопросы
        nextMeta = { ...nextMeta, is_control: r.id === null ? isControl : r.is_control };
      } catch {
        failed = true;
      }
    }
    setRemote({ ...remote, blocks: nextBlocks, quiz: nextQuiz, meta: nextMeta });
    setServerErrors(nextErrors);
    setSaving(false);
    if (failed) {
      setNotice(Object.values(nextErrors).some((e) => e.length) ? "invalid" : "failed");
      return;
    }
    // вопросы получили id с сервера — черновик сбрасываем, редактор показывает сохранённое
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
        void save();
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

  if (loadError) return <p className="p-12 text-danger">{t("loadError", { code: loadError })}</p>;
  if (!draftState.ready || !remote || !meta) return <p className="p-12 text-muted">{t("loading")}</p>;

  const status = remote.status === "published" ? "published" : "draft";
  const togglePublish = async () => {
    const next = status === "published" ? "draft" : "published";
    try {
      await api(`/admin/lessons/${remote.uuid}/status`, { method: "PUT", body: { status: next } });
      setRemote({ ...remote, status: next });
    } catch {
      setNotice("failed");
    }
  };
  const currentModule = remote.course.modules.find((m) => m.id === remote.moduleId);
  const missing = LANG_LIST.filter((l) => !meta.titles[l].trim() || doc.blocks[l].length === 0);
  const setTitle = (v: string) => setMeta((m) => (m ? { ...m, titles: { ...m.titles, [lang]: v } } : m));

  return (
    <>
      <div className="px-6 pt-6 md:px-12">
        <Breadcrumbs
          label={t("breadcrumbs")}
          items={[
            { href: "/admin/disciplines", label: t("disciplines") },
            { href: `/admin/disciplines/${remote.course.id}`, label: remote.course.code },
            { label: t("lessonN", { n: remote.number }) },
          ]}
        />
      </div>
      <AdminHeader title={meta.titles[lang] || meta.titles.ru || t("untitled")}>
        <PublishDot status={status} />
        {dirty && <span className="text-code text-muted">{t("unsaved")}</span>}
        <button
          type="button"
          onClick={() => void togglePublish()}
          disabled={status === "draft" && saved.blocks.ru.length === 0}
          title={status === "draft" && saved.blocks.ru.length === 0 ? t("publishNeedsRu") : undefined}
          className="inline-flex h-11 items-center rounded border border-ink px-6 font-medium text-ink hover:bg-surface disabled:opacity-40"
        >
          {status === "published" ? t("unpublish") : t("publish")}
        </button>
        <button type="button" onClick={() => void save()} disabled={saving} aria-busy={saving || undefined} className="inline-flex h-11 items-center gap-2 rounded bg-primary px-6 font-medium text-white hover:bg-primary-hover disabled:opacity-60">
          <Save aria-hidden="true" size={16} strokeWidth={1.5} /> {t("save")}
        </button>
      </AdminHeader>

      <div className="flex flex-col gap-6 px-6 py-6 md:px-12">
        {notice === "saved" && <Notice kind="success">{t("savedNote")}</Notice>}
        {notice === "invalid" && <Notice kind="error">{t("invalidNote")}</Notice>}
        {notice === "failed" && <Notice kind="error">{t("failedNote")}</Notice>}
        {notice === "needRuTitle" && <Notice kind="error">{t("needRuTitle")}</Notice>}
        {notice === "slugTaken" && <Notice kind="error">{t("slugTaken")}</Notice>}

        <div role="tablist" aria-label={t("sections")} className="flex gap-6 border-b border-line">
          {(["content", "quiz", "settings"] as const).map((k) => (
            <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px h-11 border-b-2 ${tab === k ? "border-primary font-medium text-primary" : "border-transparent text-muted hover:text-ink"}`}>
              {t(`tab.${k}`)}
            </button>
          ))}
        </div>

        {tab !== "settings" && <LangTabs value={lang} onChange={setLang} missing={tab === "quiz" ? quizMissing(doc.quiz) : missing} />}

        {tab === "content" && (
          <div className="grid gap-12 2xl:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-4">
              <div className="flex items-center gap-2">
                <button type="button" aria-label={t("undo")} title={t("undo")} onClick={undo} disabled={!past.length} className="flex h-11 w-11 items-center justify-center rounded hover:bg-surface disabled:opacity-30"><Undo2 aria-hidden="true" size={16} /></button>
                <button type="button" aria-label={t("redo")} title={t("redo")} onClick={redo} disabled={!future.length} className="flex h-11 w-11 items-center justify-center rounded hover:bg-surface disabled:opacity-30"><Redo2 aria-hidden="true" size={16} /></button>
                <span className="text-code text-muted">{t("editorHint")}</span>
              </div>
              <Field label={t("title")} value={meta.titles[lang]} onChange={setTitle} error={lang === "ru" && !meta.titles.ru.trim() ? t("needRuTitle") : undefined} />
              {blocks.length === 0 && <p className="text-muted">{t("emptyBlocks")}</p>}
              <BlockEditor blocks={blocks} onChange={setBlocks} errors={showErrors ? errors : []} terms={terms[lang].map(({ slug, term }) => ({ slug, term }))} circuits={remote.circuits} />
            </div>
            <section aria-label={t("preview")} className="min-w-0">
              <div className="sticky top-24 flex max-h-screen flex-col gap-4 overflow-y-auto rounded border border-line p-6">
                <p className="text-label uppercase text-muted">{t("preview")}</p>
                <h2 className="text-h2">{meta.titles[lang] || meta.titles.ru}</h2>
                {built.html ? <LessonPreview html={built.html} terms={termMap} calloutLabels={calloutLabels[lang]} circuits={circuitMap} /> : <p className="text-muted">{t("previewEmpty")}</p>}
              </div>
            </section>
          </div>
        )}

        {tab === "quiz" && (
          <div className="max-w-lesson">
            <div className="mb-6 flex flex-col gap-1">
              <Toggle label={t("isControl")} checked={meta.is_control} onChange={(v) => setMeta({ ...meta, is_control: v })} />
              <p className="text-code text-muted">{t("isControlHint")}</p>
            </div>
            <QuizEditor questions={doc.quiz} lang={lang} showErrors={showErrors} onChange={(q) => editDoc((d) => ({ ...d, quiz: q }))} />
          </div>
        )}

        {tab === "settings" && (
          <div className="grid max-w-lesson gap-6 md:grid-cols-2">
            <Field label={t("number")} value={String(remote.number)} onChange={() => undefined} readOnly hint={t("numberHint")} mono />
            <Field label={t("slug")} value={meta.slug} onChange={(v) => setMeta({ ...meta, slug: v.toLowerCase().replace(/[^a-z0-9-]/g, "") })} mono />
            <Field label={t("duration")} type="number" min={5} max={240} value={String(meta.duration_min)} onChange={(v) => setMeta({ ...meta, duration_min: Number(v) || 0 })} />
            <Field
              label={t("module")}
              value={currentModule ? `${currentModule.number}. ${currentModule.title}` : ""}
              onChange={() => undefined}
              readOnly
              hint={t("numberHint")}
            />
            <div className="md:col-span-2">
              <Field label={t("colab")} type="url" value={meta.colab_url} onChange={(v) => setMeta({ ...meta, colab_url: v })} placeholder="https://colab.research.google.com/…" />
            </div>
          </div>
        )}
      </div>
    </>
  );
}
