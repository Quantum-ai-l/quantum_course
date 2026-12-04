import { ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Link } from "@/i18n/routing";
import { getCatalog, getLibraryAll, type LibraryEntry } from "@/lib/content";

type LibraryKind = LibraryEntry["kind"];

export const revalidate = 300;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "library" });
  return { title: `${t("title")} · QazQuantum` };
}

const TABS = ["literature", "appendix", "guide"] as const;
type Tab = (typeof TABS)[number];
const KINDS: LibraryKind[] = ["textbook", "article", "online"];

export default async function LibraryPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ tab?: string; kind?: string | string[]; course?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations("library");
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "literature";
  const kinds = ([] as string[]).concat(sp.kind ?? []).filter((k) => KINDS.includes(k as LibraryKind));
  const course = sp.course ?? "";

  const [all, disciplines] = await Promise.all([getLibraryAll(), getCatalog(locale)]);
  const literature = all.filter(
    (i) =>
      i.kind !== "appendix" &&
      (kinds.length === 0 || kinds.includes(i.kind)) &&
      (!course || i.discipline === course),
  );
  const appendix = all.filter((i) => i.kind === "appendix");
  const countOf = (k: LibraryKind) => all.filter((i) => i.kind === k).length;

  return (
    <div className="mx-auto flex max-w-page flex-col gap-12 px-4 py-12 xl:px-0">
      <header className="flex flex-col gap-4">
        <SectionHeading level={1} label={t("label")} title={t("title")} />
        <p className="max-w-lesson text-muted">{t("lead")}</p>
      </header>

      {/* Вкладки — ссылки, чтобы вкладка была в адресе и страница оставалась серверной */}
      <nav aria-label={t("tabs")} className="flex gap-6 border-b border-line">
        {TABS.map((key) => (
          <Link
            key={key}
            href={{ pathname: "/library", query: key === "literature" ? {} : { tab: key } }}
            aria-current={key === tab ? "page" : undefined}
            className={`-mb-px border-b-2 py-2 ${
              key === tab ? "border-primary font-medium text-primary" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {t(`tab.${key}`)}
          </Link>
        ))}
      </nav>

      {tab === "literature" && (
        <div className="grid gap-12 lg:grid-cols-index">
          <form className="flex flex-col gap-6" aria-label={t("filters")}>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-label uppercase text-muted">{t("kindLabel")}</legend>
              {KINDS.map((k) => (
                <label key={k} className="flex items-center gap-2">
                  <input type="checkbox" name="kind" value={k} defaultChecked={kinds.includes(k)} className="h-4 w-4 accent-primary" />
                  <span>{t(`kind.${k}`)}</span>
                  <span className="font-mono text-label text-muted">({countOf(k)})</span>
                </label>
              ))}
            </fieldset>
            <div className="border-t border-line pt-6">
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-label uppercase text-muted">{t("courseLabel")}</legend>
              <label className="flex items-center gap-2">
                <input type="radio" name="course" value="" defaultChecked={!course} className="h-4 w-4 accent-primary" />
                <span>{t("allCourses")}</span>
              </label>
              {disciplines.map((d) => (
                <label key={d.slug} className="flex items-center gap-2">
                  <input type="radio" name="course" value={d.slug} defaultChecked={course === d.slug} className="h-4 w-4 accent-primary" />
                  <span className="font-mono text-code">{d.code}</span>
                </label>
              ))}
            </fieldset>
            </div>
            <button type="submit" className="h-11 rounded border border-ink px-6 font-medium text-ink hover:bg-surface">
              {t("apply")}
            </button>
          </form>

          {literature.length === 0 ? (
            <p className="font-serif text-h4 text-ink">{t("empty")}</p>
          ) : (
            <ol className="border-t border-line">
              {literature.map((item, i) => (
                <li key={i} className="grid grid-cols-num gap-y-2 border-b border-line py-6">
                  <span className="font-mono text-code text-muted">[{String(i + 1).padStart(2, "0")}]</span>
                  <div className="flex flex-col gap-2">
                    <p className="font-serif text-h4 font-semibold text-ink">
                      {item.authors && <span className="font-normal">{item.authors} — </span>}
                      {item.title}
                    </p>
                    {item.source && <p className="italic text-muted">{item.source}</p>}
                    <p className="flex flex-wrap gap-x-4 font-mono text-label text-muted">
                      <span>{t(`kind.${item.kind}`)}</span>
                      {item.year && <span>{t("year")}: <span className="text-ink">{item.year}</span></span>}
                      {item.doi && <span>DOI: {item.doi}</span>}
                      {(item.url ?? item.file_url) && (
                        <a href={(item.url ?? item.file_url)!} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-sans font-medium text-primary hover:underline">
                          {t("open")} <ArrowUpRight aria-hidden="true" size={14} strokeWidth={1.5} />
                        </a>
                      )}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {tab === "appendix" && (
        <ul className="border-t border-line">
          {appendix.map((item, i) => (
            <li key={i} className="flex flex-wrap items-baseline justify-between gap-4 border-b border-line py-6">
              <p className="font-medium text-ink">{item.title}</p>
              {item.source && (
                <p className="flex flex-wrap gap-2">
                  {item.source.split(" · ").map((s) => (
                    <code key={s} className="rounded border border-line px-2 font-mono text-code text-ink">
                      {s}
                    </code>
                  ))}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {tab === "guide" && (
        <div className="flex flex-col gap-4 rounded border border-line p-6 md:p-12">
          <p className="text-label uppercase text-quantum">{t("guideLabel")}</p>
          <p className="font-serif text-h3 text-ink">{t("guideTitle")}</p>
          <p className="max-w-lesson text-muted">{t("guidePending")}</p>
          <ul className="flex flex-col gap-2">
            {disciplines.map((d) => (
              <li key={d.slug}>
                <Link href={`/disciplines/${d.slug}`} className="text-primary hover:underline">
                  <span className="font-mono">{d.code}</span> · {d.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
