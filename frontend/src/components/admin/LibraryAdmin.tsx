"use client";

import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { STORE } from "@/lib/admin/courses";
import { useStored } from "@/lib/admin/useStored";
import { DISCIPLINES, LIBRARY, type DemoLibraryItem, type LibraryKind } from "@/lib/demo/data";
import { AdminHeader, ConfirmDialog, Field } from "./ui";

type Item = DemoLibraryItem & { id: string };
const KINDS: LibraryKind[] = ["textbook", "article", "online", "appendix"];
const initial = (): Item[] => LIBRARY.map((x, i) => ({ ...x, id: `lib${i + 1}` }));

/** Библиотека (ТЗ фронтенда, 5.7): список источников и форма. */
export function LibraryAdmin() {
  const t = useTranslations("admin.library");
  const k = useTranslations("library.kind");
  const [items, setItems] = useStored<Item[]>(STORE.library, initial());
  const [selected, setSelected] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const item = items.find((x) => x.id === selected) ?? null;
  const update = (patch: Partial<Item>) => setItems((list) => list.map((x) => (x.id === selected ? { ...x, ...patch } : x)));

  return (
    <>
      <AdminHeader label={t("label")} title={t("title")}>
        <button
          type="button"
          onClick={() => {
            const id = `lib${Date.now().toString(36)}`;
            setItems((list) => [...list, { id, kind: "textbook", title: "" }]);
            setSelected(id);
          }}
          className="inline-flex h-11 items-center gap-2 rounded bg-primary px-6 font-medium text-white hover:bg-primary-hover"
        >
          <Plus aria-hidden="true" size={16} /> {t("add")}
        </button>
      </AdminHeader>
      <div className="grid gap-12 px-6 py-6 md:px-12 xl:grid-cols-tree">
        <ul className="border-t border-line">
          {items.map((x) => (
            <li key={x.id} className="border-b border-line">
              <button
                type="button"
                onClick={() => setSelected(x.id)}
                aria-current={x.id === selected ? "true" : undefined}
                className={`flex w-full flex-col gap-1 px-2 py-2 text-left ${x.id === selected ? "bg-surface text-primary" : "text-ink hover:text-primary"}`}
              >
                <span>{x.title || t("untitled")}</span>
                <span className="text-label uppercase text-muted">{k(x.kind)}</span>
              </button>
            </li>
          ))}
        </ul>
        {item ? (
          <section className="grid max-w-lesson gap-6 md:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-label uppercase text-muted">{t("kind")}</span>
              <select value={item.kind} onChange={(e) => update({ kind: e.target.value as LibraryKind })} className="h-11 rounded border border-line bg-white px-4">
                {KINDS.map((x) => (
                  <option key={x} value={x}>{k(x)}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-label uppercase text-muted">{t("discipline")}</span>
              <select value={item.discipline ?? ""} onChange={(e) => update({ discipline: e.target.value || undefined })} className="h-11 rounded border border-line bg-white px-4">
                <option value="">{t("anyDiscipline")}</option>
                {DISCIPLINES.map((d) => (
                  <option key={d.slug} value={d.slug}>{d.code}</option>
                ))}
              </select>
            </label>
            <div className="md:col-span-2">
              <Field label={t("titleField")} value={item.title} onChange={(v) => update({ title: v })} error={!item.title.trim() ? t("required") : undefined} />
            </div>
            <Field label={t("authors")} value={item.authors ?? ""} onChange={(v) => update({ authors: v || undefined })} />
            <Field label={t("source")} value={item.source ?? ""} onChange={(v) => update({ source: v || undefined })} />
            <Field label={t("year")} type="number" value={item.year ? String(item.year) : ""} onChange={(v) => update({ year: v ? Number(v) : undefined })} mono />
            <Field label="DOI" value={item.doi ?? ""} onChange={(v) => update({ doi: v || undefined })} mono />
            <div className="md:col-span-2">
              <Field label={t("url")} type="url" value={item.url ?? ""} onChange={(v) => update({ url: v || undefined })} mono />
            </div>
            <button type="button" onClick={() => setConfirm(true)} className="inline-flex h-11 items-center gap-2 self-start rounded border border-line px-4 text-danger hover:border-danger">
              <Trash2 aria-hidden="true" size={16} strokeWidth={1.5} /> {t("remove")}
            </button>
          </section>
        ) : (
          <p className="text-muted">{t("pick")}</p>
        )}
      </div>
      <p className="px-6 pb-6 text-code text-muted md:px-12">{t("localNote")}</p>
      {confirm && item && (
        <ConfirmDialog
          title={t("remove")}
          text={t("removeText", { title: item.title || t("untitled") })}
          confirm={t("remove")}
          danger
          onConfirm={() => {
            setItems((list) => list.filter((x) => x.id !== item.id));
            setSelected(null);
            setConfirm(false);
          }}
          onCancel={() => setConfirm(false)}
        />
      )}
    </>
  );
}
