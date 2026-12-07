import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/routing";
import type { TermEntryApi } from "@/lib/content";

/**
 * Статья глоссария: термин, эквивалент на английском (если язык не английский),
 * определение и занятия, где термин встречается.
 */
export async function TermEntry({ term, headingLevel = 3 }: { term: TermEntryApi; headingLevel?: 1 | 3 }) {
  const t = await getTranslations("glossary");
  const H = headingLevel === 1 ? "h1" : "h3";

  return (
    <article id={term.slug} className="flex scroll-mt-30 flex-col gap-2 py-6">
      <H className={headingLevel === 1 ? "text-h2" : "text-h4"}>
        {headingLevel === 1 ? (
          term.term
        ) : (
          <Link href={`/glossary/${term.slug}`} className="hover:text-primary">
            {term.term}
          </Link>
        )}
        {term.en && term.en !== term.term && (
          <span lang="en" className="ml-2 font-sans text-base font-normal text-muted">
            — {term.en}
          </span>
        )}
      </H>
      <p className="max-w-lesson">{term.definition}</p>
      {term.lessons.length > 0 && (
        <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <span className="text-label uppercase text-muted">{t("lessons")}</span>
          {term.lessons.map((l) => (
            <Link key={`${l.discipline}/${l.slug}`} href={`/disciplines/${l.discipline}/lessons/${l.slug}`} className="text-primary hover:underline">
              {t("lesson", { number: l.number })}
            </Link>
          ))}
        </p>
      )}
    </article>
  );
}
