import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { TermEntry } from "@/components/glossary/TermEntry";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { getTermApi } from "@/lib/content";

export const revalidate = 300;

type Params = Promise<{ locale: string; term: string }>;

const findTerm = (locale: string, slug: string) => getTermApi(slug, locale);

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, term: slug } = await params;
  const term = await findTerm(locale, slug);
  if (!term) return {};
  return { title: `${term.term} · QazQuantum`, description: term.definition };
}

export default async function TermPage({ params }: { params: Params }) {
  const { locale, term: slug } = await params;
  setRequestLocale(locale);
  const term = await findTerm(locale, slug);
  if (!term) notFound();
  const t = await getTranslations("glossary");

  return (
    <div className="mx-auto flex max-w-lesson flex-col gap-6 px-4 py-12 xl:px-0">
      <Breadcrumbs
        label={t("breadcrumbs")}
        items={[{ href: "/glossary", label: t("title") }, { label: term.term }]}
      />
      <TermEntry term={term} headingLevel={1} />
    </div>
  );
}
