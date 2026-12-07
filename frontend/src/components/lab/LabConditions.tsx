"use client";

import { Check, X } from "lucide-react";
import { useTranslations } from "next-intl";

export type ConditionCode =
  | "circuit_mismatch"
  | "no_simulation"
  | "no_device_run"
  | "fidelity_below_threshold"
  | "analysis_quiz_not_passed";
export type Condition = { code: ConditionCode; met: boolean; step: number };

/** Условия зачёта (ТЗ фронтенда, 4.3): отметка иконкой и текстом, ссылка на шаг, где условие выполняется. */
export function LabConditions({ items, onGo }: { items: Condition[]; onGo: (step: number) => void }) {
  const t = useTranslations("lab.conditions");
  return (
    <ul className="border-t border-line">
      {items.map((c) => (
        <li key={c.code} className="flex flex-wrap items-center gap-4 border-b border-line py-4">
          {c.met ? (
            <Check aria-hidden="true" size={20} className="shrink-0 text-success" />
          ) : (
            <X aria-hidden="true" size={20} className="shrink-0 text-danger" />
          )}
          <span className="flex-1">
            <span className="sr-only">{c.met ? t("met") : t("notMet")}: </span>
            {t(c.code)}
          </span>
          {!c.met && (
            <button type="button" onClick={() => onGo(c.step)} className="text-primary hover:underline">
              {t("goTo", { step: c.step })}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
