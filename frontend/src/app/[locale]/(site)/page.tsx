import { ArrowRight } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BlochSphere } from "@/components/illustrations/BlochSphere";
import { SpinqDevice } from "@/components/illustrations/SpinqDevice";
import { LinkButton } from "@/components/ui/LinkButton";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Link } from "@/i18n/routing";
import { getCatalog, getDevicesApi } from "@/lib/content";

export const revalidate = 300;

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("home");
  const c = await getTranslations("catalog");
  const [disciplines, devices] = await Promise.all([getCatalog(locale), getDevicesApi()]);
  const stats = {
    lessons: disciplines.reduce((s, d) => s + d.lessons_count, 0),
    labs: disciplines.reduce((s, d) => s + d.labs_count, 0),
    maxQubits: Math.max(0, ...devices.map((d) => d.qubits)),
  };

  const numbers = [
    { value: stats.lessons, label: t("statLessons", { count: stats.lessons }) },
    { value: stats.labs, label: t("statLabs", { count: stats.labs }) },
    { value: stats.maxQubits, label: t("statQubits", { count: stats.maxQubits }) },
    { value: 2, label: t("statLibraries") },
  ];
  const steps = ["theory", "simulator", "device"] as const;

  return (
    <>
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

      {/* Числа */}
      <section aria-label={t("statsLabel")} className="mx-auto max-w-page px-4 xl:px-0">
        <dl className="grid grid-cols-2 border-y border-line md:grid-cols-4">
          {numbers.map((n, i) => (
            <div
              key={i}
              className={`flex flex-col-reverse gap-1 py-6 md:px-6 ${i > 0 ? "md:border-l md:border-line" : "md:pl-0"}`}
            >
              <dt className="text-muted">{n.label}</dt>
              <dd className="font-mono text-h3 font-medium text-ink">{n.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Как устроено обучение */}
      <section className="mx-auto flex max-w-page flex-col gap-12 px-4 py-24 xl:px-0">
        <SectionHeading label={t("methodLabel")} title={t("methodTitle")} />
        <ol className="grid gap-6 md:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s} className="flex flex-col gap-2 border-t-2 border-ink pt-6">
              <span className="font-mono text-code text-primary">0{i + 1}</span>
              <h3 className="text-h4">{t(`step.${s}.title`)}</h3>
              <p className="text-muted">{t(`step.${s}.text`)}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Дисциплины */}
      <section className="mx-auto flex max-w-page flex-col gap-12 px-4 pb-24 xl:px-0">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <SectionHeading label={t("disciplinesLabel")} title={t("disciplinesTitle")} />
          <Link href="/disciplines" className="inline-flex items-center gap-2 font-medium text-primary hover:underline">
            {t("allDisciplines")} <ArrowRight aria-hidden="true" size={16} strokeWidth={1.5} />
          </Link>
        </div>
        <ul className="border-t border-line">
          {disciplines.map((d) => (
            <li key={d.slug} className="border-b border-line">
              <Link
                href={`/disciplines/${d.slug}`}
                className="group grid gap-2 py-6 md:grid-cols-code md:items-baseline md:gap-6"
              >
                <span className="font-mono text-code font-medium text-ink">{d.code}</span>
                <span className="font-serif text-h4 font-semibold text-ink group-hover:text-primary">
                  {d.title}
                </span>
                <span className="font-mono text-code text-muted">
                  {c("lessons", { count: d.lessons_count })}
                  {d.credits ? <> · {c("credits", { count: d.credits })}</> : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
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
