import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CourseCard } from "@/components/home/CourseCard";
import { CourseSearch } from "@/components/home/CourseSearch";
import { EmptyState } from "@/components/ui/EmptyState";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Link } from "@/i18n/routing";
import { getCatalog, getDirections } from "@/lib/content";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "catalog" });
  return { title: `${t("title")} · QazQuantum` };
}

/** Значение параметра: при повторе в адресе (?q=a&q=b) берём первое. */
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Каталог: фильтры в адресе, отбор делает сервер (ТЗ фронтенда, 5.0в). */
export default async function CatalogPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const values = { q: one(sp.q).trim(), lang: one(sp.lang), level: one(sp.level), spinq: one(sp.spinq) !== "" };
  const direction = one(sp.direction);
  const t = await getTranslations("catalog");

  const [items, directions] = await Promise.all([
    getCatalog(locale, { ...values, direction }),
    getDirections(locale),
  ]);

  const tabs = [
    { slug: "", title: t("tabAll") },
    ...directions.filter((d) => d.courses_count > 0).map(({ slug, title }) => ({ slug, title })),
  ];
  // неизвестное направление в адресе: подсвечена «Все», сервер вернёт пустой список
  const active = tabs.some((tab) => tab.slug === direction) ? direction : "";

  /** Адрес вкладки: остальные параметры сохраняются. */
  const tabHref = (slug: string) => {
    const qs = new URLSearchParams();
    if (values.q) qs.set("q", values.q);
    if (values.lang) qs.set("lang", values.lang);
    if (values.level) qs.set("level", values.level);
    if (values.spinq) qs.set("spinq", "1");
    if (slug) qs.set("direction", slug);
    const s = qs.toString();
    return `/disciplines${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <div className="mx-auto max-w-page px-4 pt-12 xl:px-0">
        <SectionHeading level={1} label={t("label")} title={t("title")} />
      </div>
      <CourseSearch values={values} action="/disciplines" direction={direction || undefined} />

      <section className="mx-auto flex max-w-page flex-col gap-8 px-4 pb-24 pt-12 xl:px-0">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <nav aria-label={t("tabsLabel")} className="min-w-0 max-w-full">
            <ul className="flex gap-8 overflow-x-auto overflow-y-hidden border-b border-line">
              {tabs.map((tab) => {
                const selected = tab.slug === active;
                return (
                  <li key={tab.slug || "all"} className="shrink-0">
                    <Link
                      href={tabHref(tab.slug)}
                      aria-current={selected ? "page" : undefined}
                      className={`-mb-px inline-flex h-11 items-center whitespace-nowrap border-b-2 font-medium ${
                        selected ? "border-primary font-medium text-ink" : "border-transparent text-muted hover:text-ink"
                      }`}
                    >
                      {tab.title}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <p aria-live="polite" className="font-mono text-code text-muted">
            {t("found", { count: items.length })}
          </p>
        </div>

        {items.length === 0 ? (
          <EmptyState title={t("emptyTitle")}>
            <Link href="/disciplines" className="font-medium text-primary hover:underline">
              {t("reset")}
            </Link>
          </EmptyState>
        ) : (
          <ul className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {items.map((d) => (
              <li key={d.slug}>
                <CourseCard course={d} variant="full" />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
