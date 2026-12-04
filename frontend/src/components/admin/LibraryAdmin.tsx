"use client";

import { Plus, Save, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Notice } from "@/components/ui/Notice";
import { api, uploadFile } from "@/lib/api";
import { courseApi, type CourseListItem } from "@/lib/admin/courseApi";
import { useApiErrorText } from "@/lib/use-api-error";
import { AdminHeader, ConfirmDialog, Field } from "./ui";

type Kind = "textbook" | "article" | "online" | "appendix";
/** Источник из GET /admin/library; id = null — новый, ещё не сохранённый. */
type Item = {
  id: string | null;
  kind: Kind;
  discipline_id: string | null;
  title: string;
  authors: string | null;
  source: string | null;
  year: number | null;
  url: string | null;
  doi: string | null;
  file_id: string | null;
};
const KINDS: Kind[] = ["textbook", "article", "online", "appendix"];
const blank = (): Item => ({ id: null, kind: "textbook", discipline_id: null, title: "", authors: null, source: null, year: null, url: null, doi: null, file_id: null });

/** Библиотека (ТЗ фронтенда, 5.7): список источников и форма; сохранение — /admin/library. */
export function LibraryAdmin() {
  const t = useTranslations("admin.library");
  const k = useTranslations("library.kind");
  const errorText = useApiErrorText();
  const [items, setItems] = useState<Item[] | null>(null);
  const [courses, setCourses] = useState<CourseListItem[]>([]);
  const [form, setForm] = useState<Item | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api<Item[]>("/admin/library").then(setItems, setError);
    courseApi.list().then(setCourses, () => undefined);
  }, []);

  const original = items?.find((x) => x.id === form?.id) ?? null;
  const dirty = Boolean(form && JSON.stringify(form) !== JSON.stringify(original));
  const pick = (item: Item) => {
    setForm(item);
    setError(null);
    setSaved(false);
  };
  const set = (patch: Partial<Item>) => form && setForm({ ...form, ...patch });

  const save = async () => {
    if (!form) return;
    setBusy(true);
    setError(null);
    try {
      const { id, ...body } = form;
      const res = id ? await api<Item>(`/admin/library/${id}`, { method: "PATCH", body }) : await api<Item>("/admin/library", { method: "POST", body });
      setItems((list) => (id ? (list ?? []).map((x) => (x.id === id ? res : x)) : [...(list ?? []), res]));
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
        await api(`/admin/library/${form.id}`, { method: "DELETE" });
      } catch (e) {
        setError(e);
        return;
      }
    }
    setItems((list) => (list ?? []).filter((x) => x.id !== form.id));
    setForm(null);
  };

  return (
    <>
      <AdminHeader label={t("label")} title={t("title")}>
        <button
          type="button"
          onClick={() => pick(blank())}
          className="inline-flex h-11 items-center gap-2 rounded bg-primary px-6 font-medium text-white hover:bg-primary-hover"
        >
          <Plus aria-hidden="true" size={16} /> {t("add")}
        </button>
      </AdminHeader>
      <div className="grid gap-12 px-6 py-6 md:px-12 xl:grid-cols-tree">
        {items === null ? (
          <p className="text-muted">{error ? errorText(error) : t("loading")}</p>
        ) : (
          <ul className="border-t border-line">
            {items.map((x) => (
              <li key={x.id} className="border-b border-line">
                <button
                  type="button"
                  onClick={() => pick(x)}
                  aria-current={x.id === form?.id ? "true" : undefined}
                  className={`flex w-full flex-col gap-1 px-2 py-2 text-left ${x.id === form?.id ? "bg-surface text-primary" : "text-ink hover:text-primary"}`}
                >
                  <span>{x.title || t("untitled")}</span>
                  <span className="text-label uppercase text-muted">{k(x.kind)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {form ? (
          <section className="grid max-w-lesson gap-6 md:grid-cols-2">
            {saved && !dirty && <div className="md:col-span-2"><Notice kind="success">{t("saved")}</Notice></div>}
            {error !== null && items !== null && <div className="md:col-span-2"><Notice kind="error">{errorText(error)}</Notice></div>}
            <label className="flex flex-col gap-1">
              <span className="text-label uppercase text-muted">{t("kind")}</span>
              <select value={form.kind} onChange={(e) => set({ kind: e.target.value as Kind })} className="h-11 rounded border border-line bg-white px-4">
                {KINDS.map((x) => (
                  <option key={x} value={x}>{k(x)}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-label uppercase text-muted">{t("discipline")}</span>
              <select value={form.discipline_id ?? ""} onChange={(e) => set({ discipline_id: e.target.value || null })} className="h-11 rounded border border-line bg-white px-4">
                <option value="">{t("anyDiscipline")}</option>
                {courses.map((d) => (
                  <option key={d.id} value={d.id}>{d.code}</option>
                ))}
              </select>
            </label>
            <div className="md:col-span-2">
              <Field label={t("titleField")} value={form.title} onChange={(v) => set({ title: v })} error={!form.title.trim() ? t("required") : undefined} />
            </div>
            <Field label={t("authors")} value={form.authors ?? ""} onChange={(v) => set({ authors: v || null })} />
            <Field label={t("source")} value={form.source ?? ""} onChange={(v) => set({ source: v || null })} />
            <Field label={t("year")} type="number" value={form.year ? String(form.year) : ""} onChange={(v) => set({ year: v ? Number(v) : null })} mono />
            <Field label="DOI" value={form.doi ?? ""} onChange={(v) => set({ doi: v || null })} mono />
            <div className="md:col-span-2">
              <Field label={t("url")} type="url" value={form.url ?? ""} onChange={(v) => set({ url: v || null })} mono />
            </div>
            <div className="flex flex-col gap-2 md:col-span-2">
              <span className="text-label uppercase text-muted">{t("file")}</span>
              {form.file_id && (
                <a href={`/api/v1/files/${form.file_id}`} target="_blank" rel="noopener" className="text-primary hover:underline">
                  {t("fileOpen")}
                </a>
              )}
              <label className="inline-flex h-11 cursor-pointer items-center self-start rounded border border-line px-4 text-code text-ink hover:border-primary">
                {form.file_id ? t("fileReplace") : t("fileUpload")}
                <input
                  type="file"
                  accept="application/pdf"
                  className="sr-only"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    try {
                      set({ file_id: (await uploadFile(file)).id });
                    } catch (err) {
                      setError(err);
                    }
                  }}
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-4 md:col-span-2">
              <button
                type="button"
                onClick={() => void save()}
                disabled={busy || !dirty || !form.title.trim()}
                className="inline-flex h-11 items-center gap-2 rounded bg-primary px-6 font-medium text-white hover:bg-primary-hover disabled:opacity-60"
              >
                <Save aria-hidden="true" size={16} strokeWidth={1.5} /> {t("save")}
              </button>
              <button type="button" onClick={() => setConfirm(true)} className="inline-flex h-11 items-center gap-2 rounded border border-line px-4 text-danger hover:border-danger">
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
          text={t("removeText", { title: form.title || t("untitled") })}
          confirm={t("remove")}
          danger
          onConfirm={() => void remove()}
          onCancel={() => setConfirm(false)}
        />
      )}
    </>
  );
}
