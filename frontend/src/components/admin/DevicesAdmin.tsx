"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useMemo } from "react";
import { StatusDot } from "@/components/ui/StatusDot";
import { STORE } from "@/lib/admin/courses";
import { useStored } from "@/lib/admin/useStored";
import { DEVICES } from "@/lib/demo/data";
import { AdminHeader } from "./ui";
import { useAudit } from "./UsersAdmin";

type DeviceStatus = "available" | "busy" | "maintenance" | "offline";
type Slot = { at: string; state: "free" | "booked" | "maintenance"; who?: string };
type DeviceRow = { name: string; qubits: number; status: DeviceStatus; slots: Slot[] };

const TONE = { available: "primary", busy: "ink", maintenance: "muted", offline: "muted" } as const;
const STATUSES: DeviceStatus[] = ["available", "busy", "maintenance", "offline"];

/** Демо-расписание: ближайшие 5 будних дней, 5 сеансов по 90 минут, пара записей. */
function initialDevices(): DeviceRow[] {
  const days: Date[] = [];
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  while (days.length < 5) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) days.push(new Date(d));
  }
  return DEVICES.map((dev, k) => ({
    name: dev.name,
    qubits: dev.qubits,
    status: dev.status,
    slots: days.flatMap((day, i) =>
      [600, 690, 780, 870, 960].map((m, j) => {
        const at = new Date(day);
        at.setMinutes(m);
        const booked = (i + j + k) % 7 === 0;
        return { at: at.toISOString(), state: booked ? ("booked" as const) : ("free" as const), who: booked ? "Алия Касымова" : undefined };
      }),
    ),
  }));
}

/** Устройства (ТЗ фронтенда, 5.8): состояние и расписание на неделю; закрыть время на обслуживание, отменить запись. */
export function DevicesAdmin({ me }: { me: string }) {
  const t = useTranslations("admin.devices");
  const format = useFormatter();
  const initial = useMemo(initialDevices, []);
  const [devices, setDevices] = useStored<DeviceRow[]>(STORE.devices, initial);
  const [, setAudit] = useAudit();

  const log = (entity: string, data: string) =>
    setAudit((l) => [{ id: `a${Date.now()}`, at: new Date().toISOString(), actor: me, action: "edit_device", entity, data }, ...l]);

  const setSlot = (name: string, at: string, state: Slot["state"]) => {
    setDevices((list) => list.map((dv) => (dv.name === name ? { ...dv, slots: dv.slots.map((s) => (s.at === at ? { ...s, state, who: undefined } : s)) } : dv)));
    log(name, `${format.dateTime(new Date(at), { dateStyle: "short", timeStyle: "short" })}: ${t(`slot.${state}`)}`);
  };

  return (
    <>
      <AdminHeader label={t("label")} title={t("title")} />
      <div className="flex flex-col gap-12 px-6 py-6 md:px-12">
        {devices.map((dv) => {
          const days = [...new Set(dv.slots.map((s) => s.at.slice(0, 10)))];
          return (
            <section key={dv.name} aria-labelledby={`dev-${dv.name}`} className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-6">
                <h2 id={`dev-${dv.name}`} className="font-mono text-h4 text-ink">{dv.name}</h2>
                <span className="font-mono text-code text-muted">{t("qubits", { count: dv.qubits })}</span>
                <StatusDot tone={TONE[dv.status]}>{t(`status.${dv.status}`)}</StatusDot>
                <label className="ml-auto flex items-center gap-2">
                  <span className="text-label uppercase text-muted">{t("changeStatus")}</span>
                  <select
                    value={dv.status}
                    onChange={(e) => {
                      const status = e.target.value as DeviceStatus;
                      setDevices((list) => list.map((x) => (x.name === dv.name ? { ...x, status } : x)));
                      log(dv.name, `status: ${status}`);
                    }}
                    className="h-11 rounded border border-line bg-white px-4"
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>{t(`status.${s}`)}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="grid grid-cols-5 gap-2 overflow-x-auto">
                {days.map((day) => (
                  <div key={day} className="flex min-w-30 flex-col gap-2">
                    <p className="text-center text-label uppercase text-muted">
                      {format.dateTime(new Date(`${day}T12:00:00`), { weekday: "short", day: "numeric", month: "short" })}
                    </p>
                    {dv.slots
                      .filter((s) => s.at.startsWith(day))
                      .map((s) => (
                        <div key={s.at} className={`flex flex-col gap-1 rounded border p-2 ${s.state === "booked" ? "border-primary" : s.state === "maintenance" ? "border-line bg-surface" : "border-line"}`}>
                          <span className="font-mono text-code text-ink">{format.dateTime(new Date(s.at), { hour: "2-digit", minute: "2-digit" })}</span>
                          <span className="text-label text-muted">{s.state === "booked" ? s.who : t(`slot.${s.state}`)}</span>
                          {s.state === "free" && (
                            <button type="button" onClick={() => setSlot(dv.name, s.at, "maintenance")} className="text-left text-label text-primary hover:underline">
                              {t("closeSlot")}
                            </button>
                          )}
                          {s.state === "maintenance" && (
                            <button type="button" onClick={() => setSlot(dv.name, s.at, "free")} className="text-left text-label text-primary hover:underline">
                              {t("openSlot")}
                            </button>
                          )}
                          {s.state === "booked" && (
                            <button type="button" onClick={() => setSlot(dv.name, s.at, "free")} className="text-left text-label text-danger hover:underline">
                              {t("cancelBooking")}
                            </button>
                          )}
                        </div>
                      ))}
                  </div>
                ))}
              </div>
            </section>
          );
        })}
        <p className="text-code text-muted">{t("localNote")}</p>
      </div>
    </>
  );
}
