"use client";

import { useTranslations } from "next-intl";
import { GATES, GROUPS, type GateId } from "@/lib/circuit/gates";

export const DRAG_GATE = "application/x-qq-gate";

/**
 * Палитра вентилей 240 px (ТЗ фронтенда, 5.3), по группам. Вентиль перетаскивается на линию
 * кубита или выбирается кликом — тогда следующий клик по клетке ставит его (выбор держится,
 * пока не нажат Esc или тот же вентиль ещё раз).
 */
export function Palette({ armed, onArm }: { armed: GateId | null; onArm: (g: GateId | null) => void }) {
  const t = useTranslations("composer");
  return (
    <div className="flex flex-col gap-6 p-6">
      <p className="text-label uppercase text-muted">{t("gates")}</p>
      {GROUPS.map((group) => (
        <section key={group} aria-label={t(`group.${group}`)} className="flex flex-col gap-2">
          <p className="text-label uppercase text-muted">{t(`group.${group}`)}</p>
          <div className={`grid gap-2 ${group === "multi" ? "grid-cols-2" : "grid-cols-3"}`}>
            {GATES.filter((g) => g.group === group).map((g) => (
              <button
                key={g.id}
                type="button"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(DRAG_GATE, g.id);
                  e.dataTransfer.effectAllowed = "copy";
                }}
                onClick={() => onArm(armed === g.id ? null : g.id)}
                aria-pressed={armed === g.id}
                title={t(`gate.${g.id}`)}
                aria-label={`${t(`gate.${g.id}`)}${g.key ? ` (${g.key.toUpperCase()})` : ""}`}
                className={`flex h-12 items-center justify-center rounded border bg-white font-mono text-code ${
                  armed === g.id ? "border-primary text-primary" : "border-line text-ink hover:border-ink"
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
        </section>
      ))}
      <p className="border-t border-line pt-4 text-code text-muted">{t("paletteHint")}</p>
    </div>
  );
}
