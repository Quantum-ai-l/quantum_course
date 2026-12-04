"use client";

import { ArrowUpRight, Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { CircuitView } from "@/components/quantum/CircuitView";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Notice } from "@/components/ui/Notice";
import { Link } from "@/i18n/routing";
import { initialCourses, initialLab, missingLangs, STORE, type AdminCourse, type AdminLab } from "@/lib/admin/courses";
import { useStored } from "@/lib/admin/useStored";
import { CIRCUITS } from "@/lib/demo/lessons";
import { parseCounts } from "@/lib/lab/metrics";
import { fromDemoQuiz, QuizEditor, quizMissing } from "./QuizEditor";
import { AdminHeader, Area, Field, LangTabs, PublishDot, Toggle, type Lang } from "./ui";

/**
 * Лабораторная курса (ТЗ фронтенда, 5.7): переводы задания, стартовая и эталонная схемы,
 * «Нужно устройство SpinQ», порог F, эталонный запуск (форма counts или файл), тест анализа.
 * С устройством без эталонного запуска опубликовать нельзя — кнопка неактивна с подсказкой.
 */
export function LabEditor({ id }: { id: string }) {
  const t = useTranslations("admin.labEditor");
  const fallback = useMemo(() => initialLab(id), [id]);
  const [lab, setLab, { ready }] = useStored<AdminLab | null>(STORE.lab(id), fallback);
  const [courses] = useStored<AdminCourse[]>(STORE.courses, initialCourses());
  const [lang, setLang] = useState<Lang>("ru");
  const [tab, setTab] = useState<"task" | "quiz">("task");
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [fileError, setFileError] = useState(false);

  if (!ready) return null;
  if (!lab) return <p className="p-12 text-muted">{t("notFound")}</p>;
  // в браузере мог остаться тест старого вида (вопросы по языкам) — берём исходный
  if (!Array.isArray(lab.quiz)) {
    const old = lab.quiz as Record<string, Parameters<typeof fromDemoQuiz>[0]>;
    lab.quiz = fromDemoQuiz(old.ru ?? []);
  }

  const course = courses.find((c) => c.labs.some((l) => l.id === id));
  const update = (patch: Partial<AdminLab>) => setLab((l) => (l ? { ...l, ...patch } : l));
  const canPublish = !lab.requiresDevice || Boolean(lab.demoRun);
  const outcomes = ["00", "01", "10", "11"];
  const circuitBox = (label: string, value: string | null, onPick: (v: string | null) => void) => (
    <div className="flex flex-col gap-2 rounded border border-line p-4">
      <label className="flex flex-col gap-1">
        <span className="text-label uppercase text-muted">{label}</span>
        <select value={value ?? ""} onChange={(e) => onPick(e.target.value || null)} className="h-11 rounded border border-line bg-white px-4">
          <option value="">{t("emptyCircuit")}</option>
          {Object.entries(CIRCUITS).map(([cid, c]) => (
            <option key={cid} value={cid}>{c.title}</option>
          ))}
        </select>
      </label>
      {value && CIRCUITS[value] && (
        <>
          <div className="overflow-x-auto">
            <CircuitView circuit={CIRCUITS[value]!.definition} title={CIRCUITS[value]!.title} />
          </div>
          <Link href={{ pathname: "/composer", query: { circuit: value } }} className="inline-flex items-center gap-1 self-start text-label uppercase text-primary hover:underline">
            {t("openComposer")} <ArrowUpRight aria-hidden="true" size={14} />
          </Link>
        </>
      )}
    </div>
  );

  return (
    <>
      <div className="px-6 pt-6 md:px-12">
        <Breadcrumbs
          label={t("breadcrumbs")}
          items={[
            { href: "/admin/disciplines", label: t("disciplines") },
            ...(course ? [{ href: `/admin/disciplines/${course.id}`, label: course.code }] : []),
            { label: t("lab") },
          ]}
        />
      </div>
      <AdminHeader title={lab.title.ru || t("untitled")}>
        <PublishDot status={lab.status} />
        <span title={canPublish ? undefined : t("needDemoRun")}>
          <button
            type="button"
            disabled={lab.status === "draft" && !canPublish}
            onClick={() => update({ status: lab.status === "published" ? "draft" : "published" })}
            className="inline-flex h-11 items-center rounded border border-ink px-6 font-medium text-ink hover:bg-surface disabled:cursor-not-allowed disabled:opacity-40"
          >
            {lab.status === "published" ? t("unpublish") : t("publish")}
          </button>
        </span>
      </AdminHeader>

      <div className="flex max-w-240 flex-col gap-6 px-6 py-6 md:px-12">
        {!canPublish && <Notice kind="info">{t("needDemoRun")}</Notice>}
        <div role="tablist" aria-label={t("sections")} className="flex gap-6 border-b border-line">
          {(["task", "quiz"] as const).map((k) => (
            <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)} className={`-mb-px h-11 border-b-2 ${tab === k ? "border-primary font-medium text-primary" : "border-transparent text-muted hover:text-ink"}`}>
              {t(`tab.${k}`)}
            </button>
          ))}
        </div>
        <LangTabs value={lang} onChange={setLang} missing={tab === "task" ? missingLangs(lab.title, lab.goal) : quizMissing(lab.quiz)} />

        {tab === "task" ? (
          <>
            <Field label={t("title")} value={lab.title[lang]} onChange={(v) => update({ title: { ...lab.title, [lang]: v } })} />
            <Area label={t("goal")} value={lab.goal[lang]} onChange={(v) => update({ goal: { ...lab.goal, [lang]: v } })} rows={3} />
            <div className="grid gap-6 md:grid-cols-2">
              {circuitBox(t("starter"), lab.starterCircuit, (v) => update({ starterCircuit: v }))}
              {circuitBox(t("reference"), lab.referenceCircuit, (v) => update({ referenceCircuit: v }))}
            </div>
            <p className="text-code text-muted">{t("referenceHint")}</p>
            <div className="flex flex-wrap items-end gap-6 border-t border-line pt-6">
              <Toggle label={t("requiresDevice")} checked={lab.requiresDevice} onChange={(v) => update({ requiresDevice: v })} />
              <div className="w-60">
                <Field label={t("minFidelity")} type="number" min={0} max={1} step={0.01} value={String(lab.minFidelity)} onChange={(v) => update({ minFidelity: Math.min(1, Math.max(0, Number(v) || 0)) })} mono />
              </div>
            </div>
            {lab.requiresDevice && (
              <section className="flex flex-col gap-4 rounded border border-line p-6">
                <h2 className="text-h4">{t("demoRun")}</h2>
                <p className="text-muted">{t("demoRunText")}</p>
                {lab.demoRun && (
                  <p className="font-mono text-code text-ink">
                    {Object.entries(lab.demoRun).map(([k, v]) => `${k}: ${v}`).join(" · ")}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                  {outcomes.map((o) => (
                    <Field key={o} label={o} inputMode="numeric" value={counts[o] ?? ""} onChange={(v) => setCounts((c) => ({ ...c, [o]: v.replace(/\D/g, "") }))} mono />
                  ))}
                </div>
                {fileError && <Notice kind="error">{t("fileError")}</Notice>}
                <div className="flex flex-wrap gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      const run = Object.fromEntries(outcomes.map((o) => [o, Number(counts[o] || 0)]));
                      if (Object.values(run).some((v) => v > 0)) update({ demoRun: run });
                    }}
                    className="inline-flex h-11 items-center rounded bg-primary px-6 font-medium text-white hover:bg-primary-hover"
                  >
                    {t("saveRun")}
                  </button>
                  <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded border border-ink px-6 font-medium text-ink hover:bg-surface">
                    <Upload aria-hidden="true" size={16} strokeWidth={1.5} /> {t("uploadRun")}
                    <input
                      type="file"
                      accept=".json,.csv,.txt"
                      className="sr-only"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const parsed = parseCounts(await file.text(), 2);
                        setFileError(!parsed);
                        if (parsed) update({ demoRun: parsed });
                      }}
                    />
                  </label>
                  {lab.demoRun && (
                    <button type="button" onClick={() => update({ demoRun: null })} className="inline-flex h-11 items-center rounded border border-line px-6 text-danger hover:border-danger">
                      {t("removeRun")}
                    </button>
                  )}
                </div>
              </section>
            )}
          </>
        ) : (
          <QuizEditor questions={lab.quiz} lang={lang} onChange={(q) => update({ quiz: q })} />
        )}
        <p className="text-code text-muted">{t("autosave")}</p>
      </div>
    </>
  );
}
