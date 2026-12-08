"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Link } from "@/i18n/routing";
import { BlochVector } from "@/components/quantum/BlochVector";
import { Histogram } from "@/components/quantum/Histogram";
import { StatevectorTable } from "@/components/quantum/StatevectorTable";
import type { SimResult } from "@/lib/circuit/simulate";

type Tab = "histogram" | "statevector" | "bloch";
const TABS: Tab[] = ["histogram", "statevector", "bloch"];

export type RunState =
  | { status: "idle" }
  | { status: "running" }
  | { status: "login" }
  | { status: "done"; result: SimResult; stale: boolean; source: "server" | "browser" }
  | { status: "error"; message: string };

/** Результаты справа (ТЗ фронтенда, 5.3): вкладки «Гистограмма», «Вектор состояния», «Сфера Блоха»; поле shots. */
export function ResultsPanel({
  run,
  shots,
  onShots,
  numQubits,
  loginNeeded = false,
}: {
  run: RunState;
  shots: number;
  onShots: (n: number) => void;
  numQubits: number;
  /** Гость открыл схему больше 5 кубитов: сразу сказать, что нужен вход, не дожидаясь запуска */
  loginNeeded?: boolean;
}) {
  const t = useTranslations("composer.results");
  const [tab, setTab] = useState<Tab>("histogram");
  const [mode, setMode] = useState<"counts" | "probabilities">("counts");
  const base = useId();

  const result = run.status === "done" ? run.result : null;
  const hasCounts = Boolean(result?.counts);
  const effectiveMode = hasCounts ? mode : "probabilities";

  return (
    <div className="flex flex-col gap-6 p-6">
      <div className="flex flex-col gap-1">
        <p className="text-label uppercase text-muted">{t("label")}</p>
        <h2 className="text-h4">{t("title")}</h2>
      </div>

      <div role="tablist" aria-label={t("label")} className="flex flex-wrap gap-x-6 border-b border-line">
        {TABS.map((k) => (
          <button
            key={k}
            id={`${base}-${k}`}
            role="tab"
            type="button"
            aria-selected={tab === k}
            aria-controls={`${base}-panel`}
            onClick={() => setTab(k)}
            className={`-mb-px h-11 border-b-2 ${tab === k ? "border-primary font-medium text-ink" : "border-transparent text-muted hover:text-ink"}`}
          >
            {t(`tab.${k}`)}
          </button>
        ))}
      </div>

      <label className="flex items-center justify-between gap-4">
        <span className="text-label uppercase text-muted">{t("shots")}</span>
        <input
          type="number"
          min={1}
          max={8192}
          step={1}
          value={shots}
          onChange={(e) => onShots(Math.max(1, Math.min(8192, Math.round(Number(e.target.value) || 1))))}
          className="h-11 w-24 rounded border border-line px-2 text-right font-mono text-code focus:border-primary"
        />
      </label>

      <div id={`${base}-panel`} role="tabpanel" aria-labelledby={`${base}-${tab}`} aria-live="polite" className="flex flex-col gap-4">
        {run.status === "idle" && !loginNeeded && <p className="text-muted">{t("idle")}</p>}
        {run.status === "running" && <p className="font-mono text-code text-muted">{t("running")}</p>}
        {(run.status === "login" || (run.status === "idle" && loginNeeded)) && (
          <p className="border-l-2 border-ink pl-4">
            {t("loginRequired")}{" "}
            <Link href={{ pathname: "/login", query: { next: "/composer" } }} className="text-primary hover:underline">
              {t("loginLink")}
            </Link>
          </p>
        )}
        {run.status === "error" && <p className="border-l-2 border-danger pl-4 text-danger">{run.message}</p>}

        {result && (
          <>
            {run.status === "done" && run.source === "browser" && <p className="border-l-2 border-ink pl-4 text-code text-muted">{t("browserNote")}</p>}
            {run.status === "done" && run.stale && <p className="text-code text-muted">{t("stale")}</p>}

            {tab === "histogram" && (
              <>
                {hasCounts && (
                  <div role="group" aria-label={t("mode")} className="inline-flex self-start rounded border border-line">
                    {(["counts", "probabilities"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={effectiveMode === m}
                        onClick={() => setMode(m)}
                        className={`h-11 px-4 text-code ${effectiveMode === m ? "bg-primary text-white" : "text-text hover:bg-surface"}`}
                      >
                        {t(`modeValue.${m}`)}
                      </button>
                    ))}
                  </div>
                )}
                {effectiveMode === "counts" && result.counts ? (
                  <Histogram data={result.counts} format={(v) => String(v)} caption={t("captionCounts", { shots: result.shots })} />
                ) : (
                  <Histogram
                    data={hasCounts ? Object.fromEntries(Object.entries(result.counts!).map(([k, v]) => [k, v / result.shots])) : result.probabilities}
                    format={(v) => v.toFixed(3)}
                    caption={hasCounts ? t("captionShare", { shots: result.shots }) : t("captionExact")}
                  />
                )}
              </>
            )}

            {tab === "statevector" && (
              <>
                <p className="text-code text-muted">{t("beforeMeasure")}</p>
                {result.statevector ? (
                <StatevectorTable
                  statevector={result.statevector}
                  numQubits={numQubits}
                  labels={{
                    outcome: t("sv.outcome"),
                    amplitude: t("sv.amplitude"),
                    probability: t("sv.probability"),
                    phase: t("sv.phase"),
                    caption: t("tab.statevector"),
                  }}
                />
                ) : (
                  <p>{t("noStatevector")}</p>
                )}
              </>
            )}

            {tab === "bloch" && (
              <>
                <p className="text-code text-muted">{t("blochNote")}</p>
                <div className="grid grid-cols-2 gap-4">
                  {result.bloch.map((b, q) => (
                    <BlochVector key={q} {...b} label={`q${q}`} notes={{ pure: t("bloch.pure"), mixed: t("bloch.mixed"), maximallyMixed: t("bloch.maximallyMixed") }} />
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
