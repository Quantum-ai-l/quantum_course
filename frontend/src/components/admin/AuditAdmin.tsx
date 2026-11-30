"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { AdminHeader } from "./ui";
import { useAudit } from "./UsersAdmin";

const ACTIONS = ["publish_discipline", "edit_lesson", "change_role", "grant_lab_access", "ban_user", "edit_device"];

/** Журнал действий (ТЗ фронтенда, 5.8): таблица с фильтрами по действию и дате; записи не меняются. */
export function AuditAdmin() {
  const t = useTranslations("admin.audit");
  const format = useFormatter();
  const [events] = useAudit();
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const list = events.filter((e) => {
    const day = e.at.slice(0, 10);
    return (!action || e.action === action) && (!from || day >= from) && (!to || day <= to);
  });

  return (
    <>
      <AdminHeader label={t("label")} title={t("title")} />
      <div className="flex flex-col gap-6 px-6 py-6 md:px-12">
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex flex-col gap-1">
            <span className="text-label uppercase text-muted">{t("action")}</span>
            <select value={action} onChange={(e) => setAction(e.target.value)} className="h-11 rounded border border-line bg-white px-4">
              <option value="">{t("allActions")}</option>
              {ACTIONS.map((a) => (
                <option key={a} value={a}>{t(`name.${a}`)}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-label uppercase text-muted">{t("from")}</span>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-11 rounded border border-line px-4 font-mono text-code" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-label uppercase text-muted">{t("to")}</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-11 rounded border border-line px-4 font-mono text-code" />
          </label>
          <p aria-live="polite" className="ml-auto font-mono text-code text-muted">{t("count", { count: list.length })}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-line text-label uppercase text-muted">
                <th scope="col" className="py-2 pr-4 font-medium">{t("when")}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t("actor")}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t("action")}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t("entity")}</th>
                <th scope="col" className="py-2 font-medium">{t("data")}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((e) => (
                <tr key={e.id} className="border-b border-line">
                  <td className="whitespace-nowrap py-4 pr-4 font-mono text-code">
                    {format.dateTime(new Date(e.at), { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Almaty" })}
                  </td>
                  <td className="py-4 pr-4">{e.actor}</td>
                  <td className="py-4 pr-4">
                    <span className="font-mono text-code text-primary">{e.action}</span>
                    <span className="block text-code text-muted">{t(`name.${e.action}`)}</span>
                  </td>
                  <td className="py-4 pr-4">{e.entity}</td>
                  <td className="py-4 font-mono text-code text-muted">{e.data ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {list.length === 0 && <p className="py-6 text-muted">{t("empty")}</p>}
        </div>
      </div>
    </>
  );
}
