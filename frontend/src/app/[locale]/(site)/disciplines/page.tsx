import { ArrowRight, Search } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Tag } from "@/components/ui/Tag";
import { Link } from "@/i18n/routing";
import { getCatalog } from "@/lib/content";
import { LIBRARY_VERSIONS } from "@/lib/versions";

// Кнопка поиска становится основной, когда в форме что-то задано (без JS, через :has)
const ACTIVE_SUBMIT =
  "group-has-[input[name=q]:not(:placeholder-shown)]:border-primary group-has-[input[name=q]:not(:placeholder-shown)]:bg-primary group-has-[input[name=q]:not(:placeholder-shown)]:text-white group-has-[input[name=q]:not(:placeholder-shown)]:hover:bg-primary-hover " +
  "group-has-[select[name=lang]:not(:has(option:first-child:checked))]:border-primary group-has-[select[name=lang]:not(:has(option:first-child:checked))]:bg-primary group-has-[select[name=lang]:not(:has(option:first-child:checked))]:text-white group-has-[select[name=lang]:not(:has(option:first-child:checked))]:hover:bg-primary-hover";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "catalog" });
  return { title: `${t("title")} · QazQuantum` };
}

const LANGS = ["kk", "ru", "en"] as const;

/** Каталог: фильтры — обычная форма GET, значения в адресе (SSR, ТЗ фронтенда, раздел 2). */
export default async function CatalogPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string; lang?: string }>;
}) {
  const { locale } = await params;
  const { q = "", lang = "" } = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations("catalog");
  const langName = await getTranslations("languages");
  const items = await getCatalog(locale, { q, lang });

  return (
    <div className="mx-auto flex max-w-page flex-col gap-12 px-4 py-12 xl:px-0">
      <div className="flex flex-col gap-4">
        <SectionHeading level={1} label={t("label")} title={t("title")} />
        <p className="max-w-lesson text-muted">{t("lead")}</p>
      </div>

      <form role="search" className="group flex flex-wrap items-end gap-4 border-y border-line py-4">
        <label className="flex w-full max-w-120 flex-col gap-1">
          <span className="text-label uppercase text-muted">{t("search")}</span>
          <span className="relative">
            <Search aria-hidden="true" size={16} strokeWidth={1.5} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder={t("searchPlaceholder")}
              className="h-11 w-full rounded border border-line bg-white pl-12 pr-4 focus:border-primary"
            />
          </span>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-label uppercase text-muted">{t("language")}</span>
          <select name="lang" defaultValue={lang} className="h-11 rounded border border-line bg-white px-4">
            <option value="">{t("anyLanguage")}</option>
            {LANGS.map((l) => (
              <option key={l} value={l}>
                {langName(l)}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={`h-11 rounded border border-ink px-6 font-medium text-ink hover:bg-surface ${ACTIVE_SUBMIT}`}>
          {t("apply")}
        </button>
        <p aria-live="polite" className="ml-auto font-mono text-code text-muted">
          {t("found", { count: items.length })}
        </p>
      </form>

      {items.length === 0 ? (
        <div className="flex flex-col items-start gap-4 py-12">
          <p className="font-serif text-h4 text-ink">{t("emptyTitle")}</p>
          <Link href="/disciplines" className="text-primary hover:underline">
            {t("reset")}
          </Link>
        </div>
      ) : (
        <ul className="border-t border-line">
          {items.map((d) => (
            <li key={d.slug} className="grid gap-4 border-b border-line py-6 md:grid-cols-code md:gap-6">
              <span className="font-mono text-code font-medium text-muted">{d.code}</span>
              <div className="flex max-w-lesson flex-col gap-2">
                <h2 className="text-h4">
                  <Link href={`/disciplines/${d.slug}`} className="hover:text-primary">
                    {d.title}
                  </Link>
                </h2>
                <p>{d.summary}</p>
                <div className="flex flex-wrap gap-2 pt-2">
                  <Tag>Qiskit {LIBRARY_VERSIONS.qiskit}</Tag>
                  <Tag>PennyLane {LIBRARY_VERSIONS.pennylane}</Tag>
                  {d.uses_spinq && <Tag quantum>SpinQ</Tag>}
                </div>
              </div>
              <div className="flex flex-col gap-4 md:items-end">
                <dl className="grid grid-cols-2 gap-x-6 gap-y-1 font-mono text-code text-muted md:text-right">
                  <dt className="sr-only">{t("lessonsLabel")}</dt>
                  <dd>{t("lessons", { count: d.lessons_count })}</dd>
                  <dt className="sr-only">{t("labsLabel")}</dt>
                  <dd>{t("labs", { count: d.labs_count })}</dd>
                  <dt className="sr-only">{t("language")}</dt>
                  <dd>{d.languages.map((l) => langName(l)).join(", ")}</dd>
                </dl>
                <Link
                  href={`/disciplines/${d.slug}`}
                  className="inline-flex items-center gap-2 font-medium text-primary hover:underline"
                  aria-label={`${t("open")}: ${d.title}`}
                >
                  {t("open")} <ArrowRight aria-hidden="true" size={16} strokeWidth={1.5} />
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
