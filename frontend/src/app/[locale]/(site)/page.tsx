import { getTranslations, setRequestLocale } from "next-intl/server";
import { CourseCard } from "@/components/home/CourseCard";
import { CourseSearch } from "@/components/home/CourseSearch";
import { DirectionTabs } from "@/components/home/DirectionTabs";
import { BlochSphere } from "@/components/illustrations/BlochSphere";
import { SpinqDevice } from "@/components/illustrations/SpinqDevice";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkButton } from "@/components/ui/LinkButton";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Link } from "@/i18n/routing";
import { type CatalogItem, getCatalog, getDirections } from "@/lib/content";

// Поиск читает searchParams, страница рендерится на каждый запрос
export const dynamic = "force-dynamic";

/** Значение параметра: при повторе в адресе (?q=a&q=b) берём первое. */
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function HomePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  const values = { q: one(sp.q).trim(), lang: one(sp.lang), level: one(sp.level), spinq: one(sp.spinq) !== "" };
  const direction = one(sp.direction);
  setRequestLocale(locale);
  const t = await getTranslations("home");
  const steps = ["theory", "simulator", "device"] as const;

  const searching = Boolean(values.q || values.lang || values.level || values.spinq);
  const [all, directions] = await Promise.all([getCatalog(locale), getDirections(locale)]);
  const results = searching ? await getCatalog(locale, values) : [];

  // вкладки: только направления с курсами; курсы без направления сюда не попадают
  const byDirection: Record<string, CatalogItem[]> = {};
  for (const d of all) if (d.direction) (byDirection[d.direction.slug] ??= []).push(d);
  const tabs = directions.length
    ? directions.filter((d) => d.courses_count > 0 && byDirection[d.slug]?.length).map(({ slug, title }) => ({ slug, title }))
    : // запасной вариант, если /directions недоступен: направления из самих курсов
      Object.values(byDirection).map((list) => list[0]!.direction!);

  return (
    <>
      <CourseSearch values={values} />

      {/* Первый экран */}
      <section className="mx-auto grid max-w-page items-center gap-12 px-4 py-24 lg:grid-cols-split xl:px-0">
        <div className="flex flex-col gap-6">
          <p className="text-label uppercase text-muted">{t("label")}</p>
          <h1 className="text-h2 md:text-h1">{t("title")}</h1>
          <p className="max-w-lesson text-muted">{t("lead")}</p>
          <div className="flex flex-wrap gap-4">
            <LinkButton href="/disciplines">{t("ctaCatalog")}</LinkButton>
            <LinkButton href="/about" variant="secondary">
              {t("ctaAbout")}
            </LinkButton>
          </div>
        </div>
        <figure className="hidden flex-col items-center gap-2 lg:flex">
          <BlochSphere title={t("figure")} className="w-full max-w-120" />
          <figcaption className="font-mono text-label text-muted">{t("figure")}</figcaption>
        </figure>
      </section>

      {/* Курсы по направлениям или результаты поиска */}
      <section id="courses" className="mx-auto flex max-w-page scroll-mt-24 flex-col gap-12 px-4 pb-24 xl:px-0">
        <SectionHeading label={t("coursesLabel")} title={t("coursesTitle")} />
        {searching ? (
          <div className="flex flex-col gap-8">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
              <p aria-live="polite" className="font-mono text-code text-muted">
                {t("found", { count: results.length })}
              </p>
              <Link href="/#courses" className="font-medium text-primary hover:underline">
                {t("resetSearch")}
              </Link>
            </div>
            {results.length === 0 ? (
              <EmptyState title={t("notFoundTitle")} text={t("notFoundText")}>
                <Link href="/#courses" className="font-medium text-primary hover:underline">
                  {t("resetSearch")}
                </Link>
              </EmptyState>
            ) : (
              <ul className="grid gap-4 md:grid-cols-2">
                {results.map((d) => (
                  <li key={d.slug}>
                    <CourseCard course={d} variant="compact" />
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : tabs.length > 0 ? (
          <DirectionTabs tabs={tabs} initial={direction} courses={byDirection} label={t("coursesLabel")} />
        ) : (
          <EmptyState title={t("notFoundTitle")} />
        )}
      </section>

      {/* Как устроено обучение */}
      <section className="mx-auto flex max-w-page flex-col gap-12 px-4 py-24 xl:px-0">
        <SectionHeading label={t("methodLabel")} title={t("methodTitle")} />
        <ol className="grid gap-6 md:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s} className="flex flex-col gap-2 border-t-2 border-ink pt-6">
              <span className="font-mono text-code text-muted">0{i + 1}</span>
              <h3 className="text-h4">{t(`step.${s}.title`)}</h3>
              <p className="text-muted">{t(`step.${s}.text`)}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Лаборатория */}
      <section className="bg-surface">
        <div className="mx-auto grid max-w-page items-center gap-12 px-4 py-24 lg:grid-cols-split xl:px-0">
          <div className="flex flex-col gap-6">
            <SectionHeading label={t("labLabel")} title={t("labTitle")} />
            <p className="max-w-lesson">{t("labText")}</p>
            <div>
              <LinkButton href="/about" variant="secondary">
                {t("labMore")}
              </LinkButton>
            </div>
          </div>
          <figure className="rounded border border-line bg-white p-6">
            <SpinqDevice title={t("labFigure")} className="w-full" />
            <figcaption className="mt-4 border-t border-line pt-4 font-mono text-label text-muted">
              {t("labFigure")}
            </figcaption>
          </figure>
        </div>
      </section>
    </>
  );
}
