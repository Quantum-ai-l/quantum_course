"use client";

import { Search } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Fragment, useCallback, useEffect, useId, useState } from "react";
import { Notice } from "@/components/ui/Notice";
import { StatusDot } from "@/components/ui/StatusDot";
import { STORE } from "@/lib/admin/courses";
import { useStored } from "@/lib/admin/useStored";
import { AUDIT, type AuditEvent } from "@/lib/demo/admin";
import { api, ApiError } from "@/lib/api";
import { AdminHeader, ConfirmDialog, Toggle } from "./ui";

type Role = "student" | "teacher" | "admin";
const ROLES: Role[] = ["student", "teacher", "admin"];
type Action = "grantLab" | "revokeLab" | "ban" | "unban";

/** Пользователь из GET /admin/users. */
type ApiUser = {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  lab_access: boolean;
  can_create_courses: boolean;
  /** null — без ограничений */
  course_limit: number | null;
  courses_created: number;
  banned: boolean;
  created_at: string;
};

const PATCH: Record<Action, Partial<Pick<ApiUser, "lab_access" | "banned">>> = {
  grantLab: { lab_access: true },
  revokeLab: { lab_access: false },
  ban: { banned: true },
  unban: { banned: false },
};

/** Журнал действий демо-страниц (устройства, журнал) — хранится в браузере. */
export function useAudit() {
  return useStored<AuditEvent[]>(STORE.audit, AUDIT);
}

/**
 * Пользователи (ТЗ фронтенда, 5.8) на API: таблица (имя, почта, роль, дата регистрации,
 * доступ в лабораторию, статус), поиск и фильтр по роли; действия — с подтверждением в диалоге.
 * 1.7: в строке раскрывается карточка — роль, «Может создавать курсы» (у преподавателя) и лимит курсов.
 */
export function UsersAdmin() {
  const t = useTranslations("admin.users");
  const te = useTranslations("errors");
  const format = useFormatter();
  const [users, setUsers] = useState<ApiUser[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [roleFilter, setRoleFilter] = useState<Role | "all">("all");
  const [open, setOpen] = useState<string | null>(null);
  const [pending, setPending] = useState<{ user: ApiUser; action: Action } | null>(null);
  const [pendingRole, setPendingRole] = useState<{ user: ApiUser; role: Role } | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ limit: "100", offset: "0" });
      if (q.trim()) params.set("q", q.trim());
      if (roleFilter !== "all") params.set("role", roleFilter);
      api<ApiUser[]>(`/admin/users?${params}`)
        .then((list) => {
          setLoadError(null);
          setUsers(list);
        })
        .catch((e) => setLoadError(e instanceof ApiError ? e.code : "NETWORK_ERROR"));
    }, 250);
    return () => clearTimeout(timer);
  }, [q, roleFilter]);

  const errorText = useCallback(
    (e: unknown) => {
      const code = e instanceof ApiError ? (e.errors[0]?.code && te.has(e.errors[0].code) ? e.errors[0].code : e.code) : "NETWORK_ERROR";
      return te.has(code) ? te(code) : te("UNKNOWN");
    },
    [te],
  );

  /** PATCH /admin/users/{id}; строка берётся из ответа (сервер мог сбросить разрешение при смене роли). */
  const patchUser = async (user: ApiUser, body: Partial<Pick<ApiUser, "role" | "lab_access" | "can_create_courses" | "course_limit" | "banned">>) => {
    setNotice(null);
    try {
      const updated = await api<ApiUser>(`/admin/users/${user.id}`, { method: "PATCH", body });
      setUsers((all) => all?.map((u) => (u.id === updated.id ? updated : u)) ?? all);
    } catch (e) {
      setNotice(errorText(e));
    }
  };

  const actionsFor = (u: ApiUser): Action[] => [u.lab_access ? "revokeLab" : "grantLab", u.banned ? "unban" : "ban"];

  return (
    <>
      <AdminHeader label={t("label")} title={t("title")}>
        <label className="relative">
          <span className="sr-only">{t("search")}</span>
          <Search aria-hidden="true" size={16} strokeWidth={1.5} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search")} className="h-11 w-90 rounded border border-line pl-12 pr-4 focus:border-primary" />
        </label>
        <label className="flex items-center gap-2">
          <span className="text-label uppercase text-muted">{t("roleFilter")}</span>
          <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as Role | "all")} className="h-11 rounded border border-line bg-white px-4 focus:border-primary">
            <option value="all">{t("allRoles")}</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>{t(`role.${r}`)}</option>
            ))}
          </select>
        </label>
      </AdminHeader>
      <div className="overflow-x-auto px-6 py-6 md:px-12">
        {notice && (
          <div className="mb-6">
            <Notice kind="error">{notice}</Notice>
          </div>
        )}
        {loadError && <Notice kind="error">{t("loadError", { code: loadError })}</Notice>}
        {!users && !loadError && <p className="text-muted">{t("loading")}</p>}
        {users && (
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-line text-label uppercase text-muted">
                <th scope="col" className="py-2 pr-4 font-medium">{t("name")}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t("email")}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t("colRole")}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t("registered")}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t("lab")}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t("status")}</th>
                <th scope="col" className="py-2 font-medium"><span className="sr-only">{t("actions")}</span></th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <Fragment key={u.id}>
                  <tr className={`align-top ${open === u.id ? "" : "border-b border-line"}`}>
                    <th scope="row" className="py-4 pr-4 font-medium text-ink">{u.full_name}</th>
                    <td className="py-4 pr-4 font-mono text-code">{u.email}</td>
                    <td className="py-4 pr-4 text-code">{u.role === "student" ? t(`role.${u.role}`) : <span className="text-primary">{t(`role.${u.role}`)}</span>}</td>
                    <td className="py-4 pr-4 font-mono text-code">{format.dateTime(new Date(u.created_at), { dateStyle: "short" })}</td>
                    <td className="py-4 pr-4">{u.lab_access ? <StatusDot tone="primary">{t("yes")}</StatusDot> : <StatusDot tone="muted">{t("no")}</StatusDot>}</td>
                    <td className="py-4 pr-4">{u.banned ? <StatusDot tone="danger">{t("banned")}</StatusDot> : <StatusDot tone="ink">{t("active")}</StatusDot>}</td>
                    <td className="py-4">
                      <div className="flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          aria-expanded={open === u.id}
                          aria-label={t("settingsOpen", { name: u.full_name })}
                          onClick={() => setOpen(open === u.id ? null : u.id)}
                          className="h-11 whitespace-nowrap rounded border border-line px-4 text-code text-ink hover:border-ink"
                        >
                          {t("settings")}
                        </button>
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
                  {open === u.id && (
                    <tr className="border-b border-line bg-surface">
                      <td colSpan={7} className="px-4 py-6">
                        <UserCard
                          user={u}
                          onRole={(role) => setPendingRole({ user: u, role })}
                          onCanCreate={(v) => void patchUser(u, { can_create_courses: v })}
                          onLimit={(limit) => void patchUser(u, { course_limit: limit })}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
        {users && users.length === 0 && <p className="py-6 text-muted">{t("empty")}</p>}
      </div>
      {pendingRole && (
        <ConfirmDialog
          title={t("roleChange")}
          text={t("confirmRole", { name: pendingRole.user.full_name, role: t(`role.${pendingRole.role}`) }) + (pendingRole.role === "student" && pendingRole.user.can_create_courses ? t("confirmRoleStudent") : "")}
          confirm={t("roleChange")}
          danger={pendingRole.user.role === "admin"}
          onConfirm={() => {
            void patchUser(pendingRole.user, { role: pendingRole.role });
            setPendingRole(null);
          }}
          onCancel={() => setPendingRole(null)}
        />
      )}
      {pending && (
        <ConfirmDialog
          title={t(`action.${pending.action}`)}
          text={t(`confirm.${pending.action}`, { name: pending.user.full_name })}
          confirm={t(`action.${pending.action}`)}
          danger={pending.action === "ban"}
          onConfirm={() => {
            void patchUser(pending.user, PATCH[pending.action]);
            setPending(null);
          }}
          onCancel={() => setPending(null)}
        />
      )}
    </>
  );
}

/** Карточка пользователя (1.7): роль, «Может создавать курсы» (только у преподавателя), лимит и число созданных курсов. */
function UserCard({
  user,
  onRole,
  onCanCreate,
  onLimit,
}: {
  user: ApiUser;
  onRole: (role: Role) => void;
  onCanCreate: (v: boolean) => void;
  onLimit: (limit: number | null) => void;
}) {
  const t = useTranslations("admin.users");
  const name = useId();
  const limit = user.course_limit;
  const [limited, setLimited] = useState(limit !== null);
  const [value, setValue] = useState(String(limit ?? 3));
  const n = Number(value);
  const valid = Number.isInteger(n) && n >= 1;
  const teacher = user.role === "teacher";
  return (
    <div className="grid gap-6 md:grid-cols-3">
      <div className="flex flex-col gap-1">
        <label htmlFor={`${name}-role`} className="text-label uppercase text-muted">{t("roleLabel")}</label>
        <select id={`${name}-role`} value={user.role} onChange={(e) => e.target.value !== user.role && onRole(e.target.value as Role)} className="h-11 rounded border border-line bg-white px-4 focus:border-primary">
          {ROLES.map((r) => (
            <option key={r} value={r}>{t(`role.${r}`)}</option>
          ))}
        </select>
      </div>
      {teacher && (
        <>
          <div className="flex flex-col gap-1">
            <Toggle label={t("canCreate")} checked={user.can_create_courses} onChange={onCanCreate} />
            <p className="text-code text-muted">{t("canCreateHint")}</p>
            <p className="font-mono text-code text-ink">{t("coursesCreated", { count: user.courses_created })}</p>
          </div>
          <fieldset className="flex flex-col gap-2 border-0 p-0">
            <legend className="mb-1 text-label uppercase text-muted">{t("limit")}</legend>
            <label className="flex items-center gap-2">
              <input type="radio" name={`${name}-limit`} checked={!limited} onChange={() => { setLimited(false); onLimit(null); }} className="h-4 w-4 accent-primary" />
              {t("unlimited")}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2">
                <input type="radio" name={`${name}-limit`} checked={limited} onChange={() => setLimited(true)} className="h-4 w-4 accent-primary" />
                {t("limited")}
              </label>
              <input
                type="number"
                min={1}
                step={1}
                value={value}
                disabled={!limited}
                aria-label={t("limitValue")}
                aria-invalid={limited && !valid ? true : undefined}
                onChange={(e) => setValue(e.target.value)}
                className="h-11 w-24 rounded border border-line bg-white px-4 font-mono text-code disabled:opacity-40"
              />
              <button type="button" disabled={!limited || !valid || n === limit} onClick={() => onLimit(n)} className="h-11 rounded border border-ink px-4 text-code text-ink hover:bg-white disabled:opacity-40">
                {t("saveLimit")}
              </button>
            </div>
            {limited && !valid && <p className="text-code text-danger">{t("limitInvalid")}</p>}
          </fieldset>
        </>
      )}
    </div>
  );
}
