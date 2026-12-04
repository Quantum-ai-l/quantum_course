"use client";

import { Plus, Save, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Notice } from "@/components/ui/Notice";
import { api, ApiError } from "@/lib/api";
import type { Texts } from "@/lib/admin/courseApi";
import { missingLangs } from "@/lib/admin/courses";
import { useApiErrorText } from "@/lib/use-api-error";
import { AdminHeader, Area, ConfirmDialog, Field, LangTabs, type Lang } from "./ui";

/** Термин из GET /admin/terms; id = null — новый, ещё не сохранённый. */
type Term = { id: string | null; slug: string; terms: Texts; definitions: Texts; lessons: number };

const EMPTY: Texts = { kk: "", ru: "", en: "" };

/**
 * Глоссарий (ТЗ фронтенда, 5.7): список терминов и форма с вкладками языков.
 * Сохранение — POST/PATCH /admin/terms; термин из текста занятий удалить нельзя (409 TERM_IN_USE).
 */
export function GlossaryAdmin() {
  const t = useTranslations("admin.glossary");
  const errorText = useApiErrorText();
  const [terms, setTerms] = useState<Term[] | null>(null);
  const [form, setForm] = useState<Term | null>(null);
  const [lang, setLang] = useState<Lang>("ru");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api<Term[]>("/admin/terms").then(setTerms, setError);
  }, []);

  const original = terms?.find((x) => x.id === form?.id) ?? null;
  const dirty = Boolean(form && JSON.stringify(form) !== JSON.stringify(original));
  const pick = (term: Term) => {
    setForm(term);
    setError(null);
    setSaved(false);
  };

  const save = async () => {
    if (!form) return;
    setBusy(true);
    setError(null);
    try {
      const body = { slug: form.slug, terms: form.terms, definitions: form.definitions };
      const res = form.id
        ? await api<Term>(`/admin/terms/${form.id}`, { method: "PATCH", body })
        : await api<Term>("/admin/terms", { method: "POST", body });
      setTerms((list) => [...(list ?? []).filter((x) => x.id !== res.id), res]);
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
        await api(`/admin/terms/${form.id}`, { method: "DELETE" });
      } catch (e) {
        setError(e);
        return;
      }
    }
    setTerms((list) => (list ?? []).filter((x) => x.id !== form.id));
    setForm(null);
  };

  const fieldError = (field: string) =>
    error instanceof ApiError && error.errors.some((x) => x.field === field) ? t("ruRequired") : undefined;
  const list = [...(terms ?? [])].sort((a, b) => (a.terms.ru || a.slug).localeCompare(b.terms.ru || b.slug, "ru"));

  return (
    <>
      <AdminHeader label={t("label")} title={t("title")}>
        <button
          type="button"
          onClick={() => pick({ id: null, slug: "", terms: { ...EMPTY }, definitions: { ...EMPTY }, lessons: 0 })}
          className="inline-flex h-11 items-center gap-2 rounded bg-primary px-6 font-medium text-white hover:bg-primary-hover"
        >
          <Plus aria-hidden="true" size={16} /> {t("add")}
        </button>
      </AdminHeader>
      <div className="grid gap-12 px-6 py-6 md:px-12 xl:grid-cols-tree">
        {terms === null ? (
          <p className="text-muted">{error ? errorText(error) : t("loading")}</p>
        ) : (
          <ul className="border-t border-line">
            {list.map((x) => (
              <li key={x.id} className="border-b border-line">
                <button
                  type="button"
                  onClick={() => pick(x)}
                  aria-current={x.id === form?.id ? "true" : undefined}
                  className={`flex w-full items-baseline justify-between gap-2 px-2 py-2 text-left ${x.id === form?.id ? "bg-surface text-primary" : "text-ink hover:text-primary"}`}
                >
                  <span>{x.terms.ru || t("untitled")}</span>
                  <span className="font-mono text-label text-muted">{x.slug}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {form ? (
          <section className="flex max-w-lesson flex-col gap-6">
            {saved && !dirty && <Notice kind="success">{t("saved")}</Notice>}
            {error !== null && terms !== null && <Notice kind="error">{errorText(error)}</Notice>}
            <Field
              label={t("slug")}
              value={form.slug}
              onChange={(v) => setForm({ ...form, slug: v.toLowerCase().replace(/[^a-z0-9-]/g, "") })}
              hint={form.lessons > 0 ? t("slugLocked", { count: form.lessons }) : t("slugHint")}
              readOnly={form.lessons > 0}
              mono
            />
            <LangTabs value={lang} onChange={setLang} missing={missingLangs(form.terms, form.definitions)} />
            <Field
              label={t("term")}
              value={form.terms[lang]}
              onChange={(v) => setForm({ ...form, terms: { ...form.terms, [lang]: v } })}
              error={lang === "ru" ? fieldError("terms.ru") : undefined}
            />
            <Area
              label={t("definition")}
              value={form.definitions[lang]}
              onChange={(v) => setForm({ ...form, definitions: { ...form.definitions, [lang]: v } })}
              rows={4}
              error={fieldError(`definitions.${lang}`) && (lang === "ru" ? t("ruRequired") : t("pairRequired"))}
            />
            <div className="flex flex-wrap gap-4">
              <button
                type="button"
                onClick={() => void save()}
                disabled={busy || !dirty || !form.slug}
                className="inline-flex h-11 items-center gap-2 rounded bg-primary px-6 font-medium text-white hover:bg-primary-hover disabled:opacity-60"
              >
                <Save aria-hidden="true" size={16} strokeWidth={1.5} /> {t("save")}
              </button>
              <button
                type="button"
                onClick={() => setConfirm(true)}
                disabled={form.lessons > 0}
                title={form.lessons > 0 ? t("inUse") : undefined}
                className="inline-flex h-11 items-center gap-2 rounded border border-line px-4 text-danger hover:border-danger disabled:opacity-40"
              >
                <Trash2 aria-hidden="true" size={16} strokeWidth={1.5} /> {t("remove")}
              </button>
            </div>
          </section>
        ) : (
          <p className="text-muted">{t("pick")}</p>
        )}
      </div>
      {confirm && form && (
        <ConfirmDialog
          title={t("remove")}
          text={t("removeText", { term: form.terms.ru || form.slug })}
          confirm={t("remove")}
          danger
          onConfirm={() => void remove()}
          onCancel={() => setConfirm(false)}
        />
      )}
    </>
  );
}
