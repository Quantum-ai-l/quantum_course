"use client";

import { Redo2, Save, Trash2, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Notice } from "@/components/ui/Notice";
import { api, ApiError } from "@/lib/api";
import { buildLesson, validate, type Block, type BlockError } from "@/lib/admin/blocks";
import { STORE } from "@/lib/admin/courses";
import { courseApi, type CourseStatus, type Status } from "@/lib/admin/courseApi";
import {
  fromApi,
  LANG_LIST,
  newStep,
  questionBody,
  sameBlocks,
  sameDoc,
  stepFilled,
  toApi,
  type ApiBlock,
  type ApiCircuit,
  type ApiStep,
  type CourseInfo,
  type LessonDoc,
  type Meta,
  type QuizResponse,
  type StepDraft,
  type StepKind,
  type StepsResponse,
} from "@/lib/admin/lessonDoc";
import { useStored } from "@/lib/admin/useStored";
import { useApiErrorText } from "@/lib/use-api-error";
import { useAdmin } from "./AdminContext";
import { BlockEditor } from "./BlockEditor";
import { LessonPreview } from "./LessonPreview";
import { newQuestion, QuizEditor, quizInvalid, quizMissing, type QuizDraftQuestion } from "./QuizEditor";
import { StepList } from "./StepList";
import { AdminHeader, ConfirmDialog, Field, LangTabs, PublishDot, type Lang } from "./ui";

type Tab = "steps" | "quiz" | "settings";
type TermInfo = { slug: string; term: string; definition: string };
type Remote = {
  uuid: string;
  doc: LessonDoc;
  quizId: string | null;
  passRatio: number;
  circuits: ApiCircuit[];
  course: CourseInfo;
  number: number;
  status: Status;
  moduleId: string;
};
type NoticeState = { kind: "success" | "error"; text: string } | null;
type Errors = Record<string, BlockError[]>;

const errorKey = (stepKey: string, l: Lang) => `${stepKey}.${l}`;

/** Шаг с сервера: блоки по языкам или вопрос. */
async function loadStep(s: ApiStep): Promise<StepDraft> {
  const step: StepDraft = { ...newStep(s.kind), key: s.id, id: s.id, titles: s.titles };
  if (s.kind === "theory") {
    const res = await Promise.all(LANG_LIST.map((l) => api<{ blocks: ApiBlock[] }>(`/admin/steps/${s.id}/blocks?locale=${l}`)));
    LANG_LIST.forEach((l, i) => (step.blocks[l] = res[i]!.blocks.map(fromApi)));
  } else {
    step.question = (await api<{ question: QuizDraftQuestion | null }>(`/admin/steps/${s.id}/question`)).question;
  }
  return step;
}

/**
 * Редактор занятия (ТЗ фронтенда, 5.7): вкладки «Шаги» (список шагов, блоки или вопрос
 * выбранного шага и предпросмотр), «Контрольный тест», «Настройки»; языки ҚАЗ / РУС / ENG.
 * «Сохранить» и Ctrl+S отправляют всё изменённое; несохранённые правки лежат черновиком
 * в localStorage.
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
  const ts = useTranslations("admin.steps");
  const errorText = useApiErrorText();
  // ключ с «.steps»: черновики редактора без шагов имеют другой вид и не подхватываются
  const [draft, setDraft, draftState] = useStored<LessonDoc | null>(`${STORE.lessonDraft(id)}.steps`, null);
  const [remote, setRemote] = useState<Remote | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState<Tab>("steps");
  const [lang, setLang] = useState<Lang>("ru");
  const [selected, setSelected] = useState<string | null>(null);
  const [past, setPast] = useState<Block[][]>([]);
  const [future, setFuture] = useState<Block[][]>([]);
  const [showErrors, setShowErrors] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);
  const [confirm, setConfirm] = useState<{ step: string } | "quiz" | null>(null);
  // Статус курса (1.7): у преподавателя курс «На проверке» открывается только для чтения
  const { isTeacher } = useAdmin();
  const [courseStatus, setCourseStatus] = useState<CourseStatus | null>(null);
  const courseId = remote?.course.id;
  useEffect(() => {
    if (!courseId || !isTeacher) return;
    courseApi.get(courseId).then((c) => setCourseStatus(c.list_status)).catch(() => undefined);
  }, [courseId, isTeacher]);
  const readOnly = isTeacher && courseStatus === "review";

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let uuid = id;
        if (id.includes("--")) {
          const [discipline, slug] = id.split("--");
          uuid = (await api<{ id: string }>(`/admin/lessons/lookup?discipline=${encodeURIComponent(discipline!)}&slug=${encodeURIComponent(slug!)}`)).id;
        }
        const [res, quiz] = await Promise.all([
          api<StepsResponse>(`/admin/lessons/${uuid}/steps`),
          api<QuizResponse>(`/admin/lessons/${uuid}/quiz`),
        ]);
        const steps = await Promise.all(res.steps.map(loadStep));
        if (cancelled) return;
        const l = res.lesson;
        const meta: Meta = {
          titles: { kk: l.titles.kk ?? "", ru: l.titles.ru ?? "", en: l.titles.en ?? "" },
          slug: l.slug,
          duration_min: l.duration_min ?? 30,
          colab_url: l.colab_url ?? "",
        };
        setRemote({
          uuid,
          doc: { meta, steps, quiz: quiz.questions },
          quizId: quiz.id,
          passRatio: quiz.pass_ratio,
          circuits: res.circuits,
          course: res.discipline,
          number: l.number,
          status: l.status,
          moduleId: l.module_id,
        });
      } catch (e) {
        if (!cancelled) setLoadError(e instanceof ApiError ? e.code : "NETWORK_ERROR");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  // черновик, ссылающийся на уже удалённые на сервере шаги, сохранить нельзя — отбрасываем
  const stale = useMemo(() => {
    if (!remote || !draft) return false;
    const ids = new Set(remote.doc.steps.map((s) => s.id));
    return !Array.isArray(draft.steps) || draft.steps.some((s) => s.id !== null && !ids.has(s.id));
  }, [remote, draft]);

  const doc: LessonDoc | null = remote ? (draft && !stale ? draft : remote.doc) : null;
  const dirty = Boolean(remote && doc && !sameDoc(doc, remote.doc));
  const step = doc?.steps.find((s) => s.key === selected) ?? doc?.steps[0] ?? null;
  const blocks = useMemo(() => step?.blocks[lang] ?? [], [step, lang]);
  const known = useMemo(() => new Set(terms.ru.map((x) => x.slug)), [terms]);
  const errors = useMemo(
    () => [...validate(blocks, known), ...(step ? (serverErrors[errorKey(step.key, lang)] ?? []) : [])],
    [blocks, known, serverErrors, step, lang],
  );
  const built = useMemo(() => buildLesson(blocks), [blocks]);
  const termMap = useMemo(() => Object.fromEntries(terms[lang].map((x) => [x.slug, x])), [terms, lang]);
  const circuitMap = useMemo(() => Object.fromEntries((remote?.circuits ?? []).map((c) => [c.id, c])), [remote]);

  const stepInvalid = useCallback(
    (s: StepDraft) =>
      s.kind === "theory"
        ? !s.titles.ru.trim() || LANG_LIST.some((l) => validate(s.blocks[l], known).length > 0 || (serverErrors[errorKey(s.key, l)]?.length ?? 0) > 0)
        : Boolean(s.question && quizInvalid([s.question])),
    [known, serverErrors],
  );

  // история отмены — только для блоков открытого шага на открытом языке
  const stepKey = step?.key ?? null;
  useEffect(() => {
    setPast([]);
    setFuture([]);
  }, [stepKey, lang]);

  const edit = useCallback(
    (fn: (d: LessonDoc) => LessonDoc) => {
      if (!remote) return;
      setDraft((d) => fn(d && !stale ? d : remote.doc));
      setNotice(null);
    },
    [remote, stale, setDraft],
  );
  const editStep = (key: string, patch: (s: StepDraft) => StepDraft) =>
    edit((d) => ({ ...d, steps: d.steps.map((s) => (s.key === key ? patch(s) : s)) }));
  const putBlocks = (next: Block[]) => {
    if (!step) return;
    editStep(step.key, (s) => ({ ...s, blocks: { ...s.blocks, [lang]: next } }));
    setServerErrors((e) => ({ ...e, [errorKey(step.key, lang)]: [] }));
  };
  const setBlocks = (next: Block[]) => {
    setPast((p) => [...p.slice(-99), blocks]);
    setFuture([]);
    putBlocks(next);
  };
  const undo = () => {
    const prev = past[past.length - 1];
    if (!prev) return;
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [blocks, ...f]);
    putBlocks(prev);
  };
  const redo = () => {
    const next = future[0];
    if (!next) return;
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, blocks]);
    putBlocks(next);
  };

  const addStep = (kind: StepKind) => {
    const created = newStep(kind);
    if (kind === "question") created.question = newQuestion();
    edit((d) => {
      const at = d.steps.findIndex((s) => s.key === step?.key);
      const steps = [...d.steps];
      steps.splice(at < 0 ? steps.length : at + 1, 0, created);
      return { ...d, steps };
    });
    setSelected(created.key);
  };
  const moveStep = (from: number, to: number) =>
    edit((d) => {
      const steps = [...d.steps];
      const [moved] = steps.splice(from, 1);
      steps.splice(to, 0, moved!);
      return { ...d, steps };
    });
  const removeStep = (key: string) => {
    edit((d) => ({ ...d, steps: d.steps.filter((s) => s.key !== key) }));
    setSelected(null);
    setConfirm(null);
  };

  /** «Сохранить»: настройки, структура шагов, затем изменённые блоки, вопросы и тест. */
  const save = async () => {
    if (!remote || !doc || saving || !dirty) return;
    setShowErrors(true);
    setNotice(null);
    if (!doc.meta.titles.ru.trim()) {
      setNotice({ kind: "error", text: t("needRuTitle") });
      return;
    }
    const bad = doc.steps.find(stepInvalid);
    if (bad || quizInvalid(doc.quiz)) {
      if (bad) setSelected(bad.key);
      setTab(bad ? "steps" : "quiz");
      setNotice({ kind: "error", text: t("invalidNote") });
      return;
    }
    setSaving(true);
    // то, что уже принял сервер; текущее состояние черновика
    const saved: LessonDoc = { ...remote.doc };
    let current = doc;
    let quizId = remote.quizId;
    const nextErrors: Errors = {};
    let failure: unknown = null;
    try {
      if (JSON.stringify(current.meta) !== JSON.stringify(saved.meta)) {
        await api(`/admin/lessons/${remote.uuid}`, { method: "PATCH", body: current.meta });
        saved.meta = current.meta;
      }
      const structure = (steps: StepDraft[]) => JSON.stringify(steps.map((s) => [s.id, s.kind, s.titles]));
      if (structure(current.steps) !== structure(saved.steps)) {
        const r = await api<{ steps: ApiStep[] }>(`/admin/lessons/${remote.uuid}/steps`, {
          method: "PUT",
          body: { steps: current.steps.map((s) => ({ id: s.id, kind: s.kind, titles: s.titles })) },
        });
        // новые шаги получили id — запоминаем сразу, чтобы повтор не создал их ещё раз
        current = { ...current, steps: current.steps.map((s, i) => ({ ...s, id: r.steps[i]!.id })) };
        setDraft(current);
        const old = new Map(saved.steps.map((s) => [s.id, s]));
        saved.steps = current.steps.map((s) => {
          const before = old.get(s.id);
          return { ...s, blocks: before?.blocks ?? { kk: [], ru: [], en: [] }, question: before?.question ?? null };
        });
      }
      for (const [i, s] of current.steps.entries()) {
        const before = saved.steps[i]!;
        if (s.kind === "theory") {
          for (const l of LANG_LIST) {
            if (sameBlocks(s.blocks[l], before.blocks[l])) continue;
            try {
              await api(`/admin/steps/${s.id}/blocks?locale=${l}`, { method: "PUT", body: { blocks: s.blocks[l].map(toApi) } });
              saved.steps[i] = { ...saved.steps[i]!, blocks: { ...saved.steps[i]!.blocks, [l]: s.blocks[l] } };
            } catch (e) {
              failure = e;
              // 422: ошибки с номером блока → к блоку редактора
              if (e instanceof ApiError && e.status === 422) {
                nextErrors[errorKey(s.key, l)] = e.errors.flatMap((err) => {
                  const block = s.blocks[l][Number(err.field.split(".")[1])];
                  return block ? [{ id: block.id, code: err.code as BlockError["code"], detail: err.message }] : [];
                });
              }
            }
          }
        } else if (s.question && JSON.stringify(questionBody(s.question)) !== JSON.stringify(before.question && questionBody(before.question))) {
          const r = await api<{ question: QuizDraftQuestion }>(`/admin/steps/${s.id}/question`, { method: "PUT", body: questionBody(s.question) });
          // вопрос и варианты получили id с сервера
          saved.steps[i] = { ...saved.steps[i]!, question: r.question };
          current = { ...current, steps: current.steps.map((x) => (x.key === s.key ? { ...x, question: r.question } : x)) };
          setDraft(current);
        }
      }
      if (JSON.stringify(current.quiz) !== JSON.stringify(saved.quiz)) {
        const r = await api<QuizResponse>(`/admin/lessons/${remote.uuid}/quiz`, {
          method: "PUT",
          body: { pass_ratio: remote.passRatio, questions: current.quiz },
        });
        saved.quiz = r.questions;
        quizId = r.id;
        current = { ...current, quiz: r.questions };
        setDraft(current);
      }
    } catch (e) {
      failure = e;
    }
    setRemote({ ...remote, doc: saved, quizId });
    setServerErrors(nextErrors);
    setSaving(false);
    if (failure) {
      const code = failure instanceof ApiError ? failure.code : null;
      const text = code === "SLUG_TAKEN" ? t("slugTaken") : Object.keys(nextErrors).length ? t("invalidNote") : errorText(failure);
      setNotice({ kind: "error", text });
      return;
    }
    setDraft(null);
    setNotice({ kind: "success", text: t("savedNote") });
  };

  const deleteQuiz = async () => {
    setConfirm(null);
    if (!remote) return;
    try {
      if (remote.quizId) await api(`/admin/lessons/${remote.uuid}/quiz`, { method: "DELETE" });
      setRemote({ ...remote, quizId: null, doc: { ...remote.doc, quiz: [] } });
      setDraft((d) => (d ? { ...d, quiz: [] } : d));
    } catch (e) {
      setNotice({ kind: "error", text: errorText(e) });
    }
  };

  // Ctrl+S — сохранить; Ctrl+Z / Ctrl+Shift+Z — отмена по блокам (вне текстовых полей)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (!readOnly) void save();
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
  if (!draftState.ready || !remote || !doc) return <p className="p-12 text-muted">{t("loading")}</p>;

  const { meta } = doc;
  const status = remote.status === "published" ? "published" : "draft";
  const togglePublish = async () => {
    const next = status === "published" ? "draft" : "published";
    if (next === "published" && dirty) {
      setNotice({ kind: "error", text: t("saveFirst") });
      return;
    }
    try {
      await api(`/admin/lessons/${remote.uuid}/status`, { method: "PUT", body: { status: next } });
      setRemote({ ...remote, status: next });
      setNotice(null);
    } catch (e) {
      // сервер называет, какие шаги не готовы: field «steps.N»
      const problems =
        e instanceof ApiError && e.code === "LESSON_NOT_READY"
          ? e.errors.map((p) => (p.code === "noSteps" ? ts("problem.noSteps") : ts(`problem.${p.code}`, { n: p.field.split(".")[1] ?? "" })))
          : [];
      setNotice({ kind: "error", text: problems.length ? problems.join(" ") : errorText(e) });
    }
  };
  const currentModule = remote.course.modules.find((m) => m.id === remote.moduleId);
  const setMeta = (patch: Partial<Meta>) => edit((d) => ({ ...d, meta: { ...d.meta, ...patch } }));
  const missing = LANG_LIST.filter((l) => !meta.titles[l].trim() || doc.steps.some((s) => !stepFilled(s, l)));
  const invalid = new Set(showErrors ? doc.steps.filter(stepInvalid).map((s) => s.key) : []);
  const question = step?.question;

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
        <button type="button" disabled={readOnly} onClick={() => void togglePublish()} className="inline-flex h-11 items-center rounded border border-ink px-6 font-medium text-ink hover:bg-surface disabled:opacity-40">
          {status === "published" ? t("unpublish") : t("publish")}
        </button>
        <button type="button" onClick={() => void save()} disabled={saving || !dirty || readOnly} aria-busy={saving || undefined} className="inline-flex h-11 items-center gap-2 rounded bg-primary px-6 font-medium text-white hover:bg-primary-hover disabled:opacity-60">
          <Save aria-hidden="true" size={16} strokeWidth={1.5} /> {t("save")}
        </button>
      </AdminHeader>

      <div className="flex flex-col gap-6 px-6 py-6 md:px-12">
        {readOnly && <Notice kind="info">{t("readOnlyReview")}</Notice>}
        {notice && <Notice kind={notice.kind}>{notice.text}</Notice>}

        <div role="tablist" aria-label={t("sections")} className="flex gap-6 border-b border-line">
          {(["steps", "quiz", "settings"] as const).map((k) => (
            <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px h-11 border-b-2 ${tab === k ? "border-primary font-medium text-primary" : "border-transparent text-muted hover:text-ink"}`}>
              {t(`tab.${k}`)}
            </button>
          ))}
        </div>

        <LangTabs value={lang} onChange={setLang} missing={tab === "quiz" ? quizMissing(doc.quiz) : missing} />

        {tab === "steps" && (
          <div className="grid gap-12 lg:grid-cols-index">
            <StepList
              steps={doc.steps}
              selected={step?.key ?? null}
              lang={lang}
              invalid={invalid}
              onSelect={setSelected}
              onMove={moveStep}
              onAdd={addStep}
              onRemove={(key) => setConfirm({ step: key })}
              readOnly={readOnly}
            />
            {step && (
              <fieldset disabled={readOnly} className="m-0 grid min-w-0 items-start gap-12 border-0 p-0 2xl:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-4">
                  <Field
                    label={ts("stepTitle")}
                    value={step.titles[lang]}
                    onChange={(v) => editStep(step.key, (s) => ({ ...s, titles: { ...s.titles, [lang]: v } }))}
                    error={step.kind === "theory" && lang === "ru" && !step.titles.ru.trim() ? ts("needRuStepTitle") : undefined}
                    hint={step.kind === "question" ? ts("titleOptional") : undefined}
                  />
                  {step.kind === "theory" ? (
                    <>
                      <div className="flex items-center gap-2">
                        <button type="button" aria-label={t("undo")} title={t("undo")} onClick={undo} disabled={!past.length} className="flex h-11 w-11 items-center justify-center rounded hover:bg-surface disabled:opacity-30"><Undo2 aria-hidden="true" size={16} /></button>
                        <button type="button" aria-label={t("redo")} title={t("redo")} onClick={redo} disabled={!future.length} className="flex h-11 w-11 items-center justify-center rounded hover:bg-surface disabled:opacity-30"><Redo2 aria-hidden="true" size={16} /></button>
                        <span className="text-code text-muted">{t("editorHint")}</span>
                      </div>
                      {blocks.length === 0 && <p className="text-muted">{t("emptyBlocks")}</p>}
                      <BlockEditor key={`${step.key}.${lang}`} blocks={blocks} onChange={setBlocks} errors={showErrors ? errors : []} terms={terms[lang].map(({ slug, term }) => ({ slug, term }))} circuits={remote.circuits} />
                    </>
                  ) : (
                    <QuizEditor
                      single
                      questions={[question ?? newQuestion()]}
                      lang={lang}
                      showErrors={showErrors}
                      onChange={(q) => editStep(step.key, (s) => ({ ...s, question: q[0] ?? null }))}
                    />
                  )}
                </div>
                <section aria-label={t("preview")} className="min-w-0">
                  <div className="sticky top-24 flex max-h-screen flex-col gap-4 overflow-y-auto rounded border border-line p-6">
                    <p className="text-label uppercase text-muted">
                      {t("preview")} · {ts("position", { current: doc.steps.indexOf(step) + 1, total: doc.steps.length })}
                    </p>
                    <h2 className="text-h3">{step.titles[lang] || step.titles.ru}</h2>
                    {step.kind === "theory" ? (
                      built.html ? <LessonPreview html={built.html} terms={termMap} calloutLabels={calloutLabels[lang]} circuits={circuitMap} /> : <p className="text-muted">{t("previewEmpty")}</p>
                    ) : (
                      <>
                        <p className="text-h4 text-ink">{question?.prompts[lang] || question?.prompts.ru}</p>
                        <ul className="flex flex-col gap-2">
                          {(question?.options ?? []).map((o, i) => (
                            <li key={i} className="flex min-h-11 items-center rounded border border-line px-4 py-2">{o.texts[lang] || o.texts.ru}</li>
                          ))}
                        </ul>
                      </>
                    )}
                  </div>
                </section>
              </fieldset>
            )}
          </div>
        )}

        {tab === "quiz" && (
          <fieldset disabled={readOnly} className="m-0 flex max-w-lesson flex-col gap-6 border-0 p-0">
            <p className="text-code text-muted">{ts("quizHint")}</p>
            <QuizEditor questions={doc.quiz} lang={lang} showErrors={showErrors} onChange={(q) => edit((d) => ({ ...d, quiz: q }))} />
            {remote.quizId && (
              <button type="button" onClick={() => setConfirm("quiz")} className="inline-flex h-11 items-center gap-2 self-start rounded border border-line px-4 text-danger hover:border-danger">
                <Trash2 aria-hidden="true" size={16} strokeWidth={1.5} /> {ts("deleteQuiz")}
              </button>
            )}
          </fieldset>
        )}

        {tab === "settings" && (
          <fieldset disabled={readOnly} className="m-0 grid max-w-lesson gap-6 border-0 p-0 md:grid-cols-2">
            <div className="md:col-span-2">
              <Field label={t("title")} value={meta.titles[lang]} onChange={(v) => setMeta({ titles: { ...meta.titles, [lang]: v } })} error={lang === "ru" && !meta.titles.ru.trim() ? t("needRuTitle") : undefined} />
            </div>
            <Field label={t("number")} value={String(remote.number)} onChange={() => undefined} readOnly hint={t("numberHint")} mono />
            <Field label={t("slug")} value={meta.slug} onChange={(v) => setMeta({ slug: v.toLowerCase().replace(/[^a-z0-9-]/g, "") })} mono />
            <Field label={t("duration")} type="number" min={5} max={240} value={String(meta.duration_min)} onChange={(v) => setMeta({ duration_min: Number(v) || 0 })} />
            <Field label={t("module")} value={currentModule ? `${currentModule.number}. ${currentModule.title}` : ""} onChange={() => undefined} readOnly hint={t("numberHint")} />
            <div className="md:col-span-2">
              <Field label={t("colab")} type="url" value={meta.colab_url} onChange={(v) => setMeta({ colab_url: v })} placeholder="https://colab.research.google.com/…" />
            </div>
          </fieldset>
        )}
      </div>

      {confirm && (
        <ConfirmDialog
          title={ts(confirm === "quiz" ? "deleteQuiz" : "remove")}
          text={ts(confirm === "quiz" ? "deleteQuizText" : "removeText")}
          confirm={ts("delete")}
          danger
          onConfirm={() => (confirm === "quiz" ? void deleteQuiz() : removeStep(confirm.step))}
          onCancel={() => setConfirm(null)}
        />
      )}
    </>
  );
}
