"use client";

import { Search } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { StatusDot } from "@/components/ui/StatusDot";
import { STORE } from "@/lib/admin/courses";
import { useStored } from "@/lib/admin/useStored";
import { AUDIT, USERS, type AuditEvent, type DemoUser } from "@/lib/demo/admin";
import { AdminHeader, ConfirmDialog } from "./ui";

type Action = "grantLab" | "revokeLab" | "ban" | "unban" | "makeAdmin" | "removeAdmin";
const AUDIT_CODE: Record<Action, string> = {
  grantLab: "grant_lab_access",
  revokeLab: "grant_lab_access",
  ban: "ban_user",
  unban: "ban_user",
  makeAdmin: "change_role",
  removeAdmin: "change_role",
};

/** Запись в журнал действий (audit_log) из админки — хранится вместе с остальными правками. */
export function useAudit() {
  return useStored<AuditEvent[]>(STORE.audit, AUDIT);
}

/**
 * Пользователи (ТЗ фронтенда, 5.8): таблица (имя, почта, способы входа, дата регистрации,
 * доступ в лабораторию, статус), поиск; действия — с подтверждением в диалоге.
 */
export function UsersAdmin({ me }: { me: string }) {
  const t = useTranslations("admin.users");
  const format = useFormatter();
  const [users, setUsers] = useStored<DemoUser[]>(STORE.users, USERS);
  const [, setAudit] = useAudit();
  const [q, setQ] = useState("");
  const [pending, setPending] = useState<{ user: DemoUser; action: Action } | null>(null);

  const list = users.filter((u) => !q || `${u.name} ${u.email}`.toLowerCase().includes(q.toLowerCase()));

  const apply = (user: DemoUser, action: Action) => {
    const patch: Partial<DemoUser> = {
      grantLab: { labAccess: true },
      revokeLab: { labAccess: false },
      ban: { banned: true },
      unban: { banned: false },
      makeAdmin: { role: "admin" as const },
      removeAdmin: { role: "student" as const },
    }[action];
    setUsers((all) => all.map((u) => (u.id === user.id ? { ...u, ...patch } : u)));
    setAudit((log) => [
      { id: `a${Date.now()}`, at: new Date().toISOString(), actor: me, action: AUDIT_CODE[action], entity: user.name, data: t(`action.${action}`) },
      ...log,
    ]);
  };

  const actionsFor = (u: DemoUser): Action[] => [
    u.labAccess ? "revokeLab" : "grantLab",
    u.banned ? "unban" : "ban",
    u.role === "admin" ? "removeAdmin" : "makeAdmin",
  ];

  return (
    <>
      <AdminHeader label={t("label")} title={t("title")}>
        <label className="relative">
          <span className="sr-only">{t("search")}</span>
          <Search aria-hidden="true" size={16} strokeWidth={1.5} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} className="h-11 w-90 rounded border border-line pl-12 pr-4 focus:border-primary" />
        </label>
      </AdminHeader>
      <div className="overflow-x-auto px-6 py-6 md:px-12">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-line text-label uppercase text-muted">
              <th scope="col" className="py-2 pr-4 font-medium">{t("name")}</th>
              <th scope="col" className="py-2 pr-4 font-medium">{t("email")}</th>
              <th scope="col" className="py-2 pr-4 font-medium">{t("providers")}</th>
              <th scope="col" className="py-2 pr-4 font-medium">{t("registered")}</th>
              <th scope="col" className="py-2 pr-4 font-medium">{t("lab")}</th>
              <th scope="col" className="py-2 pr-4 font-medium">{t("status")}</th>
              <th scope="col" className="py-2 font-medium"><span className="sr-only">{t("actions")}</span></th>
            </tr>
          </thead>
          <tbody>
            {list.map((u) => (
              <tr key={u.id} className="border-b border-line align-top">
                <th scope="row" className="py-4 pr-4 font-medium text-ink">
                  {u.name}
                  {u.role === "admin" && <span className="ml-2 text-label uppercase text-primary">{t("admin")}</span>}
                </th>
                <td className="py-4 pr-4 font-mono text-code">{u.email}</td>
                <td className="py-4 pr-4 text-code">{u.providers.map((p) => t(`provider.${p}`)).join(", ")}</td>
                <td className="py-4 pr-4 font-mono text-code">{format.dateTime(new Date(u.createdAt), { dateStyle: "short" })}</td>
                <td className="py-4 pr-4">{u.labAccess ? <StatusDot tone="primary">{t("yes")}</StatusDot> : <StatusDot tone="muted">{t("no")}</StatusDot>}</td>
                <td className="py-4 pr-4">{u.banned ? <StatusDot tone="danger">{t("banned")}</StatusDot> : <StatusDot tone="ink">{t("active")}</StatusDot>}</td>
                <td className="py-4">
                  <div className="flex flex-wrap justify-end gap-2">
                    {actionsFor(u).map((a) => (
                      <button
                        key={a}
                        type="button"
                        onClick={() => setPending({ user: u, action: a })}
                        className={`h-11 whitespace-nowrap rounded border px-4 text-code ${a === "ban" ? "border-line text-danger hover:border-danger" : "border-line text-ink hover:border-ink"}`}
                      >
                        {t(`action.${a}`)}
                      </button>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.length === 0 && <p className="py-6 text-muted">{t("empty")}</p>}
        <p className="mt-6 text-code text-muted">{t("localNote")}</p>
      </div>
      {pending && (
        <ConfirmDialog
          title={t(`action.${pending.action}`)}
          text={t(`confirm.${pending.action}`, { name: pending.user.name })}
          confirm={t(`action.${pending.action}`)}
          danger={pending.action === "ban" || pending.action === "removeAdmin"}
          onConfirm={() => {
            apply(pending.user, pending.action);
            setPending(null);
          }}
          onCancel={() => setPending(null)}
        />
      )}
    </>
  );
}
