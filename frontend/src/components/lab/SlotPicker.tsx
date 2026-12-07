"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";

/**
 * Запись на устройство (ТЗ фронтенда, 4.3): неделя по дням, свободные слоты, занятые помечены,
 * подтверждение в диалоге. Слоты — демо: будни, пять сеансов по 90 минут, часть занята;
 * с API придут из расписания устройства.
 */
export function SlotPicker({ device, onBooked }: { device: string; onBooked: (startsAt: string) => void }) {
  const t = useTranslations("lab.slots");
  const format = useFormatter();
  const [confirm, setConfirm] = useState<string | null>(null);

  const days = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const out: { date: Date; slots: { at: Date; busy: boolean }[] }[] = [];
    for (let d = 1; out.length < 5; d++) {
      const day = new Date(start);
      day.setDate(start.getDate() + d);
      if (day.getDay() === 0 || day.getDay() === 6) continue;
      const slots = [600, 690, 780, 870, 960].map((minutes, i) => {
        const at = new Date(day);
        at.setMinutes(minutes);
        return { at, busy: (day.getDate() + i) % 3 === 0 };
      });
      out.push({ date: day, slots });
    }
    return out;
  }, []);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-5 gap-2">
        {days.map(({ date, slots }) => (
          <div key={date.toISOString()} className="flex flex-col gap-2">
            <p className="text-center text-label uppercase text-muted">
              {format.dateTime(date, { weekday: "short", day: "numeric", month: "short" })}
            </p>
            {slots.map(({ at, busy }) => (
              <button
                key={at.toISOString()}
                type="button"
                disabled={busy}
                onClick={() => setConfirm(at.toISOString())}
                aria-label={format.dateTime(at, { dateStyle: "full", timeStyle: "short" }) + (busy ? `, ${t("busy")}` : "")}
                className="h-11 rounded border border-line font-mono text-code text-ink hover:border-primary disabled:cursor-not-allowed disabled:bg-surface disabled:text-muted disabled:line-through"
              >
                {format.dateTime(at, { hour: "2-digit", minute: "2-digit" })}
              </button>
            ))}
          </div>
        ))}
      </div>
      <p className="text-code text-muted">{t("legend")}</p>

      {confirm && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-ink/40 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="slot-title" className="flex w-full max-w-120 flex-col gap-4 rounded border border-line bg-white p-6">
            <h2 id="slot-title" className="text-h4">
              {t("confirmTitle")}
            </h2>
            <p>{t("confirmText", { device, when: format.dateTime(new Date(confirm), { dateStyle: "full", timeStyle: "short" }) })}</p>
            <div className="flex justify-end gap-4">
              <Button variant="secondary" onClick={() => setConfirm(null)}>
                {t("cancel")}
              </Button>
              <Button
                autoFocus
                onClick={() => {
                  onBooked(confirm);
                  setConfirm(null);
                }}
              >
                {t("book")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
