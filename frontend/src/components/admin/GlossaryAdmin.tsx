"use client";

import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { l10n, missingLangs, STORE, type L10n } from "@/lib/admin/courses";
import { useStored } from "@/lib/admin/useStored";
import { TERMS } from "@/lib/demo/data";
import { AdminHeader, Area, ConfirmDialog, Field, LangTabs, type Lang } from "./ui";

type Term = { slug: string; term: L10n; definition: L10n; formula: string };

const initial = (): Term[] => TERMS.map((t) => ({ slug: t.slug, term: l10n(t.term), definition: l10n(t.definition), formula: t.formula ?? "" }));

/** Глоссарий (ТЗ фронтенда, 5.7): список терминов и форма с вкладками языков. */
export function GlossaryAdmin() {
  const t = useTranslations("admin.glossary");
  const [terms, setTerms] = useStored<Term[]>(STORE.glossary, initial());
  const [selected, setSelected] = useState<string | null>(null);
  const [lang, setLang] = useState<Lang>("ru");
  const [confirm, setConfirm] = useState(false);

  const term = terms.find((x) => x.slug === selected) ?? null;
  const update = (patch: Partial<Term>) => setTerms((list) => list.map((x) => (x.slug === selected ? { ...x, ...patch } : x)));
  const slugTaken = (s: string) => terms.some((x) => x.slug === s && x.slug !== selected);

  return (
    <>
      <AdminHeader label={t("label")} title={t("title")}>
        <button
          type="button"
          onClick={() => {
            const slug = `term-${Date.now().toString(36)}`;
            setTerms((list) => [...list, { slug, term: { ru: "", kk: "", en: "" }, definition: { ru: "", kk: "", en: "" }, formula: "" }]);
            setSelected(slug);
          }}
          className="inline-flex h-11 items-center gap-2 rounded bg-primary px-6 font-medium text-white hover:bg-primary-hover"
        >
          <Plus aria-hidden="true" size={16} /> {t("add")}
        </button>
      </AdminHeader>
      <div className="grid gap-12 px-6 py-6 md:px-12 xl:grid-cols-tree">
        <ul className="border-t border-line">
          {[...terms]
            .sort((a, b) => (a.term.ru || a.slug).localeCompare(b.term.ru || b.slug, "ru"))
            .map((x) => (
              <li key={x.slug} className="border-b border-line">
                <button
                  type="button"
                  onClick={() => setSelected(x.slug)}
                  aria-current={x.slug === selected ? "true" : undefined}
                  className={`flex w-full items-baseline justify-between gap-2 px-2 py-2 text-left ${x.slug === selected ? "bg-surface text-primary" : "text-ink hover:text-primary"}`}
                >
                  <span>{x.term.ru || t("untitled")}</span>
                  <span className="font-mono text-label text-muted">{x.slug}</span>
                </button>
              </li>
            ))}
        </ul>
        {term ? (
          <section className="flex max-w-lesson flex-col gap-6">
            <Field
              label={t("slug")}
              value={term.slug}
              onChange={(v) => {
                const s = v.toLowerCase().replace(/[^a-z0-9-]/g, "");
                if (s && !slugTaken(s)) {
                  update({ slug: s });
                  setSelected(s);
                }
              }}
              hint={t("slugHint")}
              mono
            />
            <LangTabs value={lang} onChange={setLang} missing={missingLangs(term.term, term.definition)} />
            <Field label={t("term")} value={term.term[lang]} onChange={(v) => update({ term: { ...term.term, [lang]: v } })} error={lang === "ru" && !term.term.ru.trim() ? t("ruRequired") : undefined} />
            <Area label={t("definition")} value={term.definition[lang]} onChange={(v) => update({ definition: { ...term.definition, [lang]: v } })} rows={4} />
            <Field label={t("formula")} value={term.formula} onChange={(v) => update({ formula: v })} mono hint={t("formulaHint")} />
            <button type="button" onClick={() => setConfirm(true)} className="inline-flex h-11 items-center gap-2 self-start rounded border border-line px-4 text-danger hover:border-danger">
              <Trash2 aria-hidden="true" size={16} strokeWidth={1.5} /> {t("remove")}
            </button>
          </section>
        ) : (
          <p className="text-muted">{t("pick")}</p>
        )}
      </div>
      <p className="px-6 pb-6 text-code text-muted md:px-12">{t("localNote")}</p>
      {confirm && term && (
        <ConfirmDialog
          title={t("remove")}
          text={t("removeText", { term: term.term.ru || term.slug })}
          confirm={t("remove")}
          danger
          onConfirm={() => {
            setTerms((list) => list.filter((x) => x.slug !== term.slug));
            setSelected(null);
            setConfirm(false);
          }}
          onCancel={() => setConfirm(false)}
        />
      )}
    </>
  );
}
