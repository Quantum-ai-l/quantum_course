import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { TermEntry } from "@/components/glossary/TermEntry";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { getDiscipline, getTerms, tr } from "@/lib/demo";

export const revalidate = 300;

type Params = Promise<{ locale: string; term: string }>;

async function findTerm(locale: string, slug: string) {
  return (await getTerms(locale)).find((t) => t.slug === slug) ?? null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, term: slug } = await params;
  const term = await findTerm(locale, slug);
  if (!term) return {};
  return { title: `${tr(term.term, locale)} · QazQuantum`, description: tr(term.definition, locale) };
}

export default async function TermPage({ params }: { params: Params }) {
  const { locale, term: slug } = await params;
  setRequestLocale(locale);
  const term = await findTerm(locale, slug);
  if (!term) notFound();
  const t = await getTranslations("glossary");
  const course = await getDiscipline("qc101");

  return (
    <div className="mx-auto flex max-w-lesson flex-col gap-6 px-4 py-12 xl:px-0">
      <Breadcrumbs
        label={t("breadcrumbs")}
        items={[{ href: "/glossary", label: t("title") }, { label: tr(term.term, locale) }]}
      />
      <TermEntry term={term} locale={locale} disciplineSlug={course?.slug} lessons={course?.lessons ?? []} headingLevel={1} />
    </div>
  );
}
