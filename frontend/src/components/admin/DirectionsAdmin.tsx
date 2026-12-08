"use client";

import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Notice } from "@/components/ui/Notice";
import { api, ApiError } from "@/lib/api";
import type { Texts } from "@/lib/admin/courseApi";
import { useApiErrorText } from "@/lib/use-api-error";
import { AdminHeader, ConfirmDialog, Field, LangTabs, type Lang } from "./ui";

/** Направление из GET /admin/directions; id = null — новое, ещё не сохранённое. */
type Direction = { id: string | null; slug: string; position: number; titles: Texts; courses_count: number };

const EMPTY: Texts = { kk: "", ru: "", en: "" };
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * Справочник направлений (ТЗ фронтенда, 5.8, п. 1.8): таблица с порядком и форма справа.
 * Порядок — PUT /admin/directions/order; удалить можно только направление без курсов.
 */
export function DirectionsAdmin() {
  const t = useTranslations("admin.directions");
  const errorText = useApiErrorText();
  const [items, setItems] = useState<Direction[] | null>(null);
  const [form, setForm] = useState<Direction | null>(null);
  const [lang, setLang] = useState<Lang>("ru");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api<Direction[]>("/admin/directions").then(setItems, setError);
  }, []);

  const original = items?.find((x) => x.id === form?.id) ?? null;
  const dirty = Boolean(form && JSON.stringify({ ...form, courses_count: 0 }) !== JSON.stringify({ ...original, courses_count: 0 }));
  const title = (d: Direction) => d.titles.ru || d.slug;
  const pick = (d: Direction) => {
    setForm(d);
    setError(null);
    setSaved(false);
  };

  const save = async () => {
    if (!form) return;
    setBusy(true);
    setError(null);
    try {
      const body = { slug: form.slug, titles: form.titles };
      const res = form.id
        ? await api<Direction>(`/admin/directions/${form.id}`, { method: "PATCH", body })
        : await api<Direction>("/admin/directions", { method: "POST", body });
      setItems((list) => {
        const rest = list ?? [];
        return form.id ? rest.map((x) => (x.id === res.id ? res : x)) : [...rest, res];
      });
      setForm(res);
      setSaved(true);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!form) return;
    setConfirm(false);
    if (form.id) {
      try {
        await api(`/admin/directions/${form.id}`, { method: "DELETE" });
      } catch (e) {
        setError(e);
        return;
      }
    }
    setItems((list) => (list ?? []).filter((x) => x.id !== form.id));
    setForm(null);
  };

  const move = async (index: number, delta: -1 | 1) => {
    if (!items) return;
    const next = [...items];
    [next[index], next[index + delta]] = [next[index + delta], next[index]];
    setBusy(true);
    setError(null);
    try {
      const res = await api<Direction[]>("/admin/directions/order", {
        method: "PUT",
        body: { ids: next.map((x) => x.id) },
      });
      setItems(res);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const ruMissing = error instanceof ApiError && error.errors.some((x) => x.field === "titles.ru");
  const slugBad = Boolean(form?.slug) && !SLUG.test(form?.slug ?? "");
  const iconButton =
    "inline-flex h-11 w-11 items-center justify-center rounded border border-line text-ink hover:border-primary hover:text-primary disabled:opacity-40 disabled:hover:border-line disabled:hover:text-ink";

  return (
    <>
      <AdminHeader label={t("label")} title={t("title")}>
        <button
          type="button"
          onClick={() => pick({ id: null, slug: "", position: 0, titles: { ...EMPTY }, courses_count: 0 })}
          className="inline-flex h-11 items-center gap-2 rounded bg-primary px-6 font-medium text-white hover:bg-primary-hover"
        >
          <Plus aria-hidden="true" size={16} /> {t("add")}
        </button>
      </AdminHeader>
      <div className="grid gap-12 px-6 py-6 md:px-12 xl:grid-cols-tree">
        {items === null ? (
          <p className="text-muted">{error ? errorText(error) : t("loading")}</p>
        ) : (
          <table className="w-full border-t border-line text-left">
            <caption className="sr-only">{t("list")}</caption>
            <thead>
              <tr className="border-b border-line text-label uppercase text-muted">
                <th scope="col" className="w-12 px-2 py-2 font-normal">№</th>
                <th scope="col" className="px-2 py-2 font-normal">{t("name")}</th>
                <th scope="col" className="hidden px-2 py-2 font-normal md:table-cell">slug</th>
                <th scope="col" className="px-2 py-2 text-right font-normal">{t("position")}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((x, i) => {
                const active = x.id === form?.id;
                return (
                  <tr key={x.id} className={`border-b border-line ${active ? "bg-surface" : ""}`}>
                    <td className="px-2 py-2 font-mono text-code text-muted">{i + 1}</td>
                    <td className="px-2 py-2">
                      <button
                        type="button"
                        onClick={() => pick(x)}
                        aria-current={active ? "true" : undefined}
                        className={`text-left ${active ? "text-primary" : "text-ink hover:text-primary"}`}
                      >
                        {title(x)}
                      </button>
                      <span className="block text-label text-muted">{t("courses", { count: x.courses_count })}</span>
                    </td>
                    <td className="hidden px-2 py-2 font-mono text-code text-muted md:table-cell">{x.slug}</td>
                    <td className="px-2 py-2">
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => void move(i, -1)}
                          disabled={busy || i === 0}
                          aria-label={t("up", { title: title(x) })}
                          className={iconButton}
                        >
                          <ArrowUp aria-hidden="true" size={16} strokeWidth={1.5} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void move(i, 1)}
                          disabled={busy || i === items.length - 1}
                          aria-label={t("down", { title: title(x) })}
                          className={iconButton}
                        >
                          <ArrowDown aria-hidden="true" size={16} strokeWidth={1.5} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {form ? (
          <section className="flex max-w-lesson flex-col gap-6">
            {saved && !dirty && <Notice kind="success">{t("saved")}</Notice>}
            {error !== null && items !== null && <Notice kind="error">{errorText(error)}</Notice>}
            <Field
              label={t("slug")}
              value={form.slug}
              onChange={(v) => setForm({ ...form, slug: v.toLowerCase().replace(/[^a-z0-9-]/g, "") })}
              hint={t("slugHint")}
              error={slugBad ? t("slugInvalid") : undefined}
              mono
            />
            <LangTabs
              value={lang}
              onChange={setLang}
              missing={(["kk", "ru", "en"] as const).filter((l) => !form.titles[l].trim())}
            />
            <Field
              label={t("name")}
              value={form.titles[lang]}
              onChange={(v) => setForm({ ...form, titles: { ...form.titles, [lang]: v } })}
              error={lang === "ru" && ruMissing ? t("ruRequired") : undefined}
            />
            <div className="flex flex-wrap gap-4">
              <button
                type="button"
                onClick={() => void save()}
                disabled={busy || !dirty || !form.slug || slugBad || !form.titles.ru.trim()}
                className="inline-flex h-11 items-center gap-2 rounded bg-primary px-6 font-medium text-white hover:bg-primary-hover disabled:opacity-60"
              >
                <Save aria-hidden="true" size={16} strokeWidth={1.5} /> {t("save")}
              </button>
              <button
                type="button"
                onClick={() => setConfirm(true)}
                disabled={form.courses_count > 0}
                title={form.courses_count > 0 ? t("inUse", { count: form.courses_count }) : undefined}
                className="inline-flex h-11 items-center gap-2 rounded border border-line px-4 text-danger hover:border-danger disabled:opacity-40"
              >
                <Trash2 aria-hidden="true" size={16} strokeWidth={1.5} /> {t("remove")}
              </button>
              {form.courses_count > 0 && <p className="self-center text-muted">{t("inUse", { count: form.courses_count })}</p>}
            </div>
          </section>
        ) : (
          <p className="text-muted">{t("pick")}</p>
        )}
      </div>
      {confirm && form && (
        <ConfirmDialog
          title={t("remove")}
          text={t("removeText", { title: title(form) })}
          confirm={t("remove")}
          danger
          onConfirm={() => void remove()}
          onCancel={() => setConfirm(false)}
        />
      )}
    </>
  );
}
