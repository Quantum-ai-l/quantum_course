import { Search } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { TermEntry } from "@/components/glossary/TermEntry";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { getDiscipline, getTerms, tr } from "@/lib/demo";

export const revalidate = 300;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "glossary" });
  return { title: `${t("title")} · QazQuantum` };
}

const ALPHABET: Record<string, string> = {
  ru: "АБВГДЕЖЗИКЛМНОПРСТУФХЦЧШЭЮЯ",
  kk: "АӘБВГҒДЕЖЗИЙКҚЛМНҢОӨПРСТУҰҮФХҺЦЧШІЭЮЯ",
  en: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
};

export default async function GlossaryPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const { locale } = await params;
  const { q = "" } = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations("glossary");
  const terms = await getTerms(locale, q);
  const course = await getDiscipline("qc101");

  // Группы по первой букве термина на выбранном языке
  const groups = new Map<string, typeof terms>();
  for (const term of terms) {
    const letter = tr(term.term, locale).charAt(0).toUpperCase();
    groups.set(letter, [...(groups.get(letter) ?? []), term]);
  }
  const alphabet = ALPHABET[locale] ?? ALPHABET.ru;
  // Буквы, которых нет в алфавите языка (термин без перевода), добавляются в конец указателя
  const letters = [...alphabet, ...[...groups.keys()].filter((l) => !alphabet.includes(l))];

  return (
    <div className="mx-auto flex max-w-page flex-col gap-12 px-4 py-12 xl:px-0">
      <header className="grid gap-6 lg:grid-cols-split lg:items-end">
        <div className="flex flex-col gap-4">
          <SectionHeading level={1} label={t("label")} title={t("title")} />
          <p className="max-w-lesson text-muted">{t("lead")}</p>
        </div>
        <form role="search" className="flex flex-col gap-1">
          <label htmlFor="glossary-q" className="flex justify-between text-label uppercase text-muted">
            <span>{t("search")}</span>
            <span className="font-mono normal-case">{t("total", { count: terms.length })}</span>
          </label>
          <span className="relative">
            <Search aria-hidden="true" size={16} strokeWidth={1.5} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
            <input
              id="glossary-q"
              type="search"
              name="q"
              defaultValue={q}
              placeholder={t("searchPlaceholder")}
              className="h-11 w-full rounded border border-line bg-white pl-12 pr-4 focus:border-primary"
            />
          </span>
        </form>
      </header>

      {/* Алфавитный указатель: буквы без терминов приглушены и не являются ссылками */}
      <nav aria-label={t("index")} className="sticky top-15 -mx-4 border-y border-line bg-white px-4 py-2 xl:mx-0 xl:px-0">
        <ul className="flex flex-wrap gap-x-2 font-mono text-code">
          {letters.map((l) => (
            <li key={l}>
              {groups.has(l) ? (
                <a href={`#letter-${l}`} className="inline-block px-1 font-medium text-ink hover:text-primary">
                  {l}
                </a>
              ) : (
                <span aria-hidden="true" className="inline-block px-1 text-line">
                  {l}
                </span>
              )}
            </li>
          ))}
        </ul>
      </nav>

      {terms.length === 0 ? (
        <p className="font-serif text-h4 text-ink">{t("empty")}</p>
      ) : (
        <div className="flex flex-col gap-12">
          {[...groups.entries()].map(([letter, items]) => (
            <section key={letter} aria-labelledby={`letter-${letter}`} className="grid gap-4 lg:grid-cols-index">
              <h2 id={`letter-${letter}`} className="scroll-mt-30 font-serif text-h1 text-ink">
                {letter}
              </h2>
              <ul className="border-t-2 border-ink">
                {items.map((term) => (
                  <li key={term.slug} className="border-b border-line">
                    <TermEntry term={term} locale={locale} disciplineSlug={course?.slug} lessons={course?.lessons ?? []} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
