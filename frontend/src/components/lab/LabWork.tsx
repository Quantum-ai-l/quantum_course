"use client";

import { ArrowLeft, ArrowRight, Check, Lock, Upload } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Composer } from "@/components/composer/Composer";
import { QuizRunner } from "@/components/lesson/QuizRunner";
import { CircuitView } from "@/components/quantum/CircuitView";
import { Histogram } from "@/components/quantum/Histogram";
import { HistogramCompare } from "@/components/quantum/HistogramCompare";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { Link, useRouter } from "@/i18n/routing";
import { fromDefinition, toDefinition, type Circuit } from "@/lib/circuit/model";
import { SimError, simulate } from "@/lib/circuit/simulate";
import type { CircuitDef, LabDetails } from "@/lib/demo";
import { compareRows, fidelity, normalize, parseCounts, tvd, type Dist } from "@/lib/lab/metrics";
import { LabConditions, type Condition } from "./LabConditions";
import { SlotPicker } from "./SlotPicker";

type StepKey = "goal" | "circuit" | "simulator" | "device" | "analysis" | "summary";

type Draft = {
  circuit: Circuit | null;
  /** Результат симуляции и снимок схемы, для которой он получен */
  sim: { counts: Dist; exact: Dist; circuitKey: string } | null;
  booking: string | null;
  device: { counts: Dist; source: "demo" | "upload"; ranAt: string } | null;
  quiz: { score: number; total: number } | null;
  accepted: { at: string; usedDemo: boolean } | null;
};

const EMPTY: Draft = { circuit: null, sim: null, booking: null, device: null, quiz: null, accepted: null };
const QUIZ_PASS = 0.6;
const SHOTS = 1024;

/** Точные вероятности измеряемых битов (в конструкторе кубит q измеряется в бит q). */
function measuredDistribution(def: CircuitDef): Dist {
  const r = simulate(def, 1);
  const bits = r.measured.length ? [...r.measured].sort((a, b) => b - a) : Array.from({ length: def.num_qubits }, (_, i) => def.num_qubits - 1 - i);
  const out: Dist = {};
  for (const [state, p] of Object.entries(r.probabilities)) {
    const key = bits.map((q) => state[def.num_qubits - 1 - q]).join("");
    out[key] = (out[key] ?? 0) + p;
  }
  return out;
}

const keyOf = (def: CircuitDef) => JSON.stringify(def.ops);

/**
 * Лабораторная работа (ТЗ фронтенда, 5.4): шаги с условиями перехода, черновик сохраняется
 * при каждом изменении (с API — на сервере при переходе между шагами), работу можно бросить
 * и продолжить с того же шага. После зачёта — только чтение.
 */
export function LabWork({
  labId,
  step: stepParam,
  storageKey,
  title,
  goal,
  theory,
  lessons,
  requiresDevice,
  device,
  minFidelity,
  labAccess,
  details,
}: {
  labId: string;
  step: number;
  storageKey: string;
  title: string;
  goal: string;
  theory: string;
  lessons: { href: string; label: string }[];
  requiresDevice: boolean;
  device: string | null;
  minFidelity: number;
  labAccess: boolean;
  details: Pick<LabDetails, "starter" | "reference" | "demoRun" | "quiz">;
}) {
  const t = useTranslations("lab");
  const format = useFormatter();
  const router = useRouter();
  const steps: StepKey[] = requiresDevice
    ? ["goal", "circuit", "simulator", "device", "analysis", "summary"]
    : ["goal", "circuit", "simulator", "analysis", "summary"];
  const numberOf = (k: StepKey) => steps.indexOf(k) + 1;

  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [loaded, setLoaded] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);
  const [uploadText, setUploadText] = useState<Record<string, string>>({});
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [finishError, setFinishError] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  // Черновик работы: восстановить и сохранять при каждом изменении
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) setDraft({ ...EMPTY, ...(JSON.parse(raw) as Draft) });
    } catch {
      // нет доступа к хранилищу — работа начнётся заново
    }
    setLoaded(true);
  }, [storageKey]);

  const save = useCallback(
    (update: (d: Draft) => Draft) =>
      setDraft((d) => {
        const next = update(d);
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // не сохранится между заходами
        }
        return next;
      }),
    [storageKey],
  );

  const circuit = draft.circuit ?? fromDefinition(details.starter);
  const def = useMemo(() => toDefinition(circuit), [circuit]);
  const readOnly = Boolean(draft.accepted);

  const circuitValid = useMemo(() => {
    if (!def.ops.some((o) => o.gate === "measure") || def.ops.length < 2) return false;
    try {
      simulate(def, 1);
      return true;
    } catch {
      return false;
    }
  }, [def]);
  const simFresh = Boolean(draft.sim && draft.sim.circuitKey === keyOf(def));
  const reference = useMemo(() => measuredDistribution(details.reference), [details.reference]);
  const matchesReference = useMemo(() => {
    if (!circuitValid) return false;
    try {
      return fidelity(measuredDistribution(def), reference) > 0.999;
    } catch {
      return false;
    }
  }, [def, reference, circuitValid]);

  const deviceDist = draft.device ? normalize(draft.device.counts) : null;
  const F = draft.sim && deviceDist ? fidelity(draft.sim.exact, deviceDist) : null;
  const T = draft.sim && deviceDist ? tvd(draft.sim.exact, deviceDist) : null;
  const quizPassed = Boolean(draft.quiz && draft.quiz.score / draft.quiz.total >= QUIZ_PASS);

  // Можно ли идти дальше с шага (таблица ТЗ фронтенда, 5.4)
  const done: Record<StepKey, boolean> = {
    goal: true,
    circuit: circuitValid,
    simulator: simFresh,
    device: Boolean(draft.device),
    analysis: quizPassed,
    summary: Boolean(draft.accepted),
  };
  const reachable = (() => {
    for (let i = 0; i < steps.length; i++) if (!done[steps[i]!]) return i + 1;
    return steps.length;
  })();
  const step = Math.min(Math.max(1, stepParam), steps.length);
  const key = steps[step - 1]!;
  const go = (n: number) => router.push(`/labs/${labId}/${n}`);

  // Прямой адрес на ещё закрытый шаг — на последний доступный
  useEffect(() => {
    if (loaded && !readOnly && step > reachable) router.replace(`/labs/${labId}/${reachable}`);
  }, [loaded, readOnly, step, reachable, labId, router]);

  const conditions: Condition[] = [
    { code: "circuit_mismatch", met: matchesReference, step: numberOf("circuit") },
    { code: "no_simulation", met: simFresh, step: numberOf("simulator") },
    ...(requiresDevice ? [{ code: "no_device_run" as const, met: Boolean(draft.device), step: numberOf("device") }] : []),
    ...(requiresDevice
      ? [{ code: "fidelity_below_threshold" as const, met: F !== null && F >= minFidelity, step: numberOf("device") }]
      : []),
    { code: "analysis_quiz_not_passed", met: quizPassed, step: numberOf("analysis") },
  ];

  const onCircuitChange = useCallback(
    (c: Circuit) => save((d) => (JSON.stringify(d.circuit) === JSON.stringify(c) ? d : { ...d, circuit: c })),
    [save],
  );
  const labMode = useMemo(() => ({ onChange: onCircuitChange }), [onCircuitChange]);

  const runSimulation = () => {
    setSimError(null);
    try {
      const r = simulate(def, SHOTS);
      save((d) => ({ ...d, sim: { counts: r.counts ?? {}, exact: measuredDistribution(def), circuitKey: keyOf(def) } }));
    } catch (e) {
      setSimError(e instanceof SimError ? t(`errors.${e.code}`) : t("errors.unknown"));
    }
  };

  const bits = details.reference.num_clbits;
  const outcomes = Array.from({ length: 2 ** bits }, (_, i) => i.toString(2).padStart(bits, "0"));
  const submitUpload = (counts: Dist | null) => {
    if (!counts || Object.values(counts).reduce((a, b) => a + b, 0) === 0) {
      setUploadError(t("device.uploadError"));
      return;
    }
    setUploadError(null);
    save((d) => ({ ...d, device: { counts, source: "upload", ranAt: d.booking ?? new Date().toISOString() } }));
  };

  const finish = () => {
    if (conditions.every((c) => c.met)) {
      setFinishError(false);
      save((d) => ({ ...d, accepted: { at: new Date().toISOString(), usedDemo: d.device?.source === "demo" } }));
    } else {
      setFinishError(true);
    }
  };

  const nav = (
    <div className="flex flex-wrap justify-between gap-4 border-t border-line pt-6">
      {step > 1 ? (
        <Button variant="secondary" onClick={() => go(step - 1)}>
          <ArrowLeft aria-hidden="true" size={16} strokeWidth={1.5} /> {t("back")}
        </Button>
      ) : (
        <span />
      )}
      {key !== "summary" && (
        <Button onClick={() => go(step + 1)} disabled={!done[key] && !readOnly}>
          {t("next")} <ArrowRight aria-hidden="true" size={16} strokeWidth={1.5} />
        </Button>
      )}
    </div>
  );

  return (
    <div className="flex min-h-0 flex-1">
      {/* Шаги */}
      <nav aria-label={t("stepsLabel")} className="hidden w-60 shrink-0 overflow-y-auto border-r border-line bg-surface lg:block">
        <p className="px-6 pb-2 pt-6 text-label uppercase text-muted">{t("stepsLabel")}</p>
        <ol>
          {steps.map((k, i) => {
            const n = i + 1;
            const locked = !readOnly && n > reachable;
            const current = n === step;
            const passed = done[k] && k !== "summary";
            return (
              <li key={k}>
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => go(n)}
                  aria-current={current ? "step" : undefined}
                  className={`flex w-full items-center gap-4 border-l-2 px-6 py-2 text-left ${
                    current ? "border-primary bg-white font-medium text-ink" : "border-transparent text-text hover:text-primary"
                  } disabled:cursor-not-allowed disabled:text-muted`}
                >
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-label ${passed ? "border-success text-success" : current ? "border-primary text-primary" : "border-line"}`}>
                    {passed ? <Check aria-label={t("stepDone")} size={12} strokeWidth={2.5} /> : locked ? <Lock aria-label={t("stepLocked")} size={12} /> : n}
                  </span>
                  {t(`step.${k}`)}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Рабочая область */}
      <main id="content" className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <div className={`flex flex-col gap-6 px-4 py-6 md:px-12 ${key === "circuit" && !readOnly ? "" : "mx-auto w-full max-w-240"}`}>
          <header className="flex flex-col gap-2">
            <p className="text-label uppercase text-primary">
              {t("stepOf", { n: step, total: steps.length })} · {t(`step.${key}`)}
            </p>
            <h1 className="text-h3">{title}</h1>
            {readOnly && draft.accepted && (
              <Notice kind="success">
                {t("accepted", { date: format.dateTime(new Date(draft.accepted.at), { dateStyle: "long" }) })}
                {draft.accepted.usedDemo && ` · ${t("acceptedDemo")}`}
              </Notice>
            )}
          </header>

          {key === "goal" && (
            <section className="flex max-w-lesson flex-col gap-4 text-lesson">
              <p className="border-l-2 border-primary pl-6 font-medium text-ink">{goal}</p>
              <p>{theory}</p>
              {lessons.length > 0 && (
                <div className="flex flex-col gap-2 text-base">
                  <p className="text-label uppercase text-muted">{t("lessonsLabel")}</p>
                  <ul className="flex flex-wrap gap-x-6 gap-y-2">
                    {lessons.map((l) => (
                      <li key={l.href}>
                        <Link href={l.href} className="text-primary hover:underline">{l.label}</Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}
        </div>

        {key === "circuit" &&
          (readOnly ? (
            <div className="mx-auto w-full max-w-240 px-4 md:px-12">
              <div className="overflow-x-auto rounded border border-line p-6">
                <CircuitView circuit={def} title={title} />
              </div>
            </div>
          ) : loaded ? (
            <div className="flex min-h-0 flex-1 flex-col border-y border-line">
              <Composer
                key={storageKey}
                initial={circuit}
                initialTitle={title}
                lab={labMode}
              />
              <p className="px-6 py-2 text-code text-muted">{circuitValid ? t("circuit.ok") : t("circuit.need")}</p>
            </div>
          ) : null)}

        <div className="mx-auto flex w-full max-w-240 flex-col gap-6 px-4 py-6 md:px-12">
          {key === "simulator" && (
            <section className="flex flex-col gap-6">
              <div className="overflow-x-auto rounded border border-line p-4">
                <CircuitView circuit={def} title={title} />
              </div>
              {!readOnly && (
                <Button onClick={runSimulation} className="self-start">
                  {t("sim.run", { shots: SHOTS })}
                </Button>
              )}
              {simError && <Notice kind="error">{simError}</Notice>}
              {draft.sim && !simFresh && !readOnly && <p className="text-muted">{t("sim.stale")}</p>}
              {draft.sim && (
                <>
                  <Histogram data={draft.sim.counts} format={(v) => String(v)} caption={t("sim.caption", { shots: SHOTS })} />
                  {/* Совпадение с ожидаемым — без показа эталонной схемы */}
                  <Notice kind={matchesReference ? "success" : "error"}>{matchesReference ? t("sim.match") : t("sim.mismatch")}</Notice>
                </>
              )}
            </section>
          )}

          {key === "device" && (
            <section className="flex flex-col gap-6">
              {draft.device ? (
                <>
                  <Notice kind="success">
                    {draft.device.source === "demo" ? t("device.usingDemo") : t("device.uploaded")}
                  </Notice>
                  <Histogram data={draft.device.counts} format={(v) => String(v)} caption={t("device.caption", { device: device ?? "" })} />
                  {!readOnly && (
                    <Button variant="secondary" className="self-start" onClick={() => save((d) => ({ ...d, device: null }))}>
                      {t("device.reset")}
                    </Button>
                  )}
                </>
              ) : labAccess ? (
                <>
                  {draft.booking ? (
                    <p className="border-l-2 border-primary pl-4">
                      {t("device.booked", { when: format.dateTime(new Date(draft.booking), { dateStyle: "full", timeStyle: "short" }) })}
                    </p>
                  ) : (
                    <div className="flex flex-col gap-4">
                      <h2 className="text-h4">{t("device.bookTitle", { device: device ?? "" })}</h2>
                      <SlotPicker device={device ?? ""} onBooked={(at) => save((d) => ({ ...d, booking: at }))} />
                    </div>
                  )}
                  <div className="flex flex-col gap-4 rounded border border-line p-6">
                    <h2 className="text-h4">{t("device.uploadTitle")}</h2>
                    <p className="text-muted">{t("device.uploadText")}</p>
                    <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                      {outcomes.map((o) => (
                        <label key={o} className="flex flex-col gap-1">
                          <span className="font-mono text-code text-muted">{o}</span>
                          <input
                            inputMode="numeric"
                            value={uploadText[o] ?? ""}
                            onChange={(e) => setUploadText((u) => ({ ...u, [o]: e.target.value.replace(/\D/g, "") }))}
                            className="h-11 rounded border border-line px-4 font-mono text-code focus:border-primary"
                          />
                        </label>
                      ))}
                    </div>
                    {uploadError && <Notice kind="error">{uploadError}</Notice>}
                    <div className="flex flex-wrap items-center gap-4">
                      <Button onClick={() => submitUpload(Object.fromEntries(outcomes.map((o) => [o, Number(uploadText[o] || 0)])))}>
                        {t("device.save")}
                      </Button>
                      <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded border border-ink px-6 font-medium text-ink hover:bg-surface">
                        <Upload aria-hidden="true" size={16} strokeWidth={1.5} /> {t("device.file")}
                        <input
                          type="file"
                          accept=".json,.csv,.txt"
                          className="sr-only"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (file) submitUpload(parseCounts(await file.text(), bits));
                          }}
                        />
                      </label>
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-start gap-4 rounded border border-line bg-surface p-6">
                  <h2 className="text-h4">{t("device.noAccessTitle")}</h2>
                  <p className="max-w-lesson">{t("device.noAccessText", { device: device ?? "" })}</p>
                  <Button
                    onClick={() =>
                      save((d) => ({ ...d, device: { counts: details.demoRun.counts, source: "demo", ranAt: details.demoRun.ranAt } }))
                    }
                  >
                    {t("device.useDemo")}
                  </Button>
                </div>
              )}
            </section>
          )}

          {key === "analysis" && draft.sim && (
            <section className="flex flex-col gap-6">
              {deviceDist ? (
                <>
                  <HistogramCompare left={draft.sim.exact} right={deviceDist} leftTitle={t("analysis.sim")} rightTitle={t("analysis.device", { device: device ?? "" })} />
                  <div className="overflow-x-auto">
                    <table className="w-full text-left font-mono text-code">
                      <thead>
                        <tr className="border-b border-line font-sans text-label uppercase text-muted">
                          <th scope="col" className="py-2 pr-4 font-medium">{t("analysis.outcome")}</th>
                          <th scope="col" className="py-2 pr-4 font-medium">{t("analysis.simCol")}</th>
                          <th scope="col" className="py-2 pr-4 font-medium">{t("analysis.deviceCol")}</th>
                          <th scope="col" className="py-2 font-medium">{t("analysis.diff")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {compareRows(draft.sim.exact, deviceDist).map((r) => (
                          <tr key={r.outcome} className="border-b border-line">
                            <th scope="row" className="py-2 pr-4 font-normal text-quantum">{r.outcome}</th>
                            <td className="py-2 pr-4">{r.sim.toFixed(3)}</td>
                            <td className="py-2 pr-4">{r.device.toFixed(3)}</td>
                            <td className="py-2">{(r.diff >= 0 ? "+" : "−") + Math.abs(r.diff).toFixed(3)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <dl className="grid grid-cols-2 border-y border-line">
                    <div className="flex flex-col gap-1 py-4 pr-6">
                      <dt className="text-label uppercase text-muted">{t("analysis.fidelity")}</dt>
                      <dd className={`font-mono text-h3 ${F! >= minFidelity ? "text-success" : "text-danger"}`}>
                        {F!.toFixed(3)}
                        <span className="ml-2 text-code text-muted">{t("analysis.threshold", { value: minFidelity.toFixed(2) })}</span>
                      </dd>
                    </div>
                    <div className="flex flex-col gap-1 border-l border-line py-4 pl-6">
                      <dt className="text-label uppercase text-muted">TVD</dt>
                      <dd className="font-mono text-h3 text-ink">{T!.toFixed(3)}</dd>
                    </div>
                  </dl>
                  <p className="text-code text-muted">{F! >= minFidelity ? t("analysis.passText") : t("analysis.failText")}</p>
                </>
              ) : (
                <Notice kind="info">{t("analysis.noDevice")}</Notice>
              )}
              <div className="flex flex-col gap-4 border-t border-line pt-6">
                <h2 className="text-h4">{t("analysis.quizTitle")}</h2>
                <QuizRunner
                  storageKey={`${storageKey}.quiz`}
                  questions={details.quiz}
                  nextHref={null}
                  lessonHref={`/labs/${labId}/${step}`}
                  onFinish={(score, total) =>
                    save((d) => (d.quiz?.score === score && d.quiz?.total === total ? d : { ...d, quiz: { score, total } }))
                  }
                  finishedActions={
                    quizPassed ? (
                      <Button onClick={() => go(step + 1)}>
                        {t("toSummary")} <ArrowRight aria-hidden="true" size={16} strokeWidth={1.5} />
                      </Button>
                    ) : (
                      <p className="self-center text-danger">{t("analysis.quizFail", { percent: QUIZ_PASS * 100 })}</p>
                    )
                  }
                />
              </div>
            </section>
          )}

          {key === "summary" && (
            <section className="flex flex-col gap-6">
              <h2 className="text-h4">{t("conditions.title")}</h2>
              <LabConditions items={conditions} onGo={go} />
              {finishError && <Notice kind="error">{t("finishError")}</Notice>}
              {readOnly ? (
                <div className="flex flex-wrap items-center gap-4">
                  <Button disabled>{t("pdf")}</Button>
                  <span className="text-code text-muted">{t("pdfSoon")}</span>
                </div>
              ) : (
                <Button onClick={finish} className="self-start">
                  {t("finish")}
                </Button>
              )}
            </section>
          )}

          {nav}
        </div>
      </main>

      {/* Сведения о работе */}
      <aside className="hidden w-60 shrink-0 overflow-y-auto border-l border-line p-6 xl:block">
        <dl className="flex flex-col gap-4">
          {[
            [t("info.device"), device ?? t("info.simulatorOnly")],
            [t("info.ranAt"), draft.device ? format.dateTime(new Date(draft.device.ranAt), { dateStyle: "short", timeStyle: "short" }) : "—"],
            [t("info.shots"), String(draft.device ? Object.values(draft.device.counts).reduce((a, b) => a + b, 0) : SHOTS)],
            [t("info.threshold"), minFidelity.toFixed(2)],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-col gap-1">
              <dt className="text-label uppercase text-muted">{k}</dt>
              <dd className="font-mono text-code text-ink">{v}</dd>
            </div>
          ))}
        </dl>
        {!readOnly &&
          (confirmReset ? (
            <div className="mt-12 flex flex-col gap-2">
              <p className="text-code text-ink">{t("resetConfirm")}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    save(() => EMPTY);
                    try {
                      localStorage.removeItem(`${storageKey}.quiz`);
                    } catch {
                      // ничего страшного
                    }
                    setConfirmReset(false);
                    go(1);
                  }}
                  className="h-11 rounded border border-danger px-4 text-code text-danger"
                >
                  {t("resetYes")}
                </button>
                <button type="button" onClick={() => setConfirmReset(false)} className="h-11 rounded border border-line px-4 text-code">
                  {t("resetNo")}
                </button>
              </div>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmReset(true)} className="mt-12 text-code text-muted underline hover:text-danger">
              {t("reset")}
            </button>
          ))}
      </aside>
    </div>
  );
}
