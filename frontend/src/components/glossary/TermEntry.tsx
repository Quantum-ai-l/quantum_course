import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/routing";
import { tr, type DemoLesson, type DemoTerm } from "@/lib/demo";

/**
 * Статья глоссария: термин, эквивалент на английском (если язык не английский),
 * определение, формула и занятия, где термин встречается.
 */
export async function TermEntry({
  term,
  locale,
  disciplineSlug,
  lessons,
  headingLevel = 3,
}: {
  term: DemoTerm;
  locale: string;
  disciplineSlug?: string;
  lessons: DemoLesson[];
  headingLevel?: 1 | 3;
}) {
  const t = await getTranslations("glossary");
  const H = headingLevel === 1 ? "h1" : "h3";
  const english = locale !== "en" ? term.term.en : undefined;
  const linked = term.lessons
    .map((n) => lessons.find((l) => l.number === n))
    .filter((l): l is DemoLesson => Boolean(l));

  return (
    <article id={term.slug} className="flex scroll-mt-30 flex-col gap-2 py-6">
      <H className={headingLevel === 1 ? "text-h2" : "text-h4"}>
        {headingLevel === 1 ? (
          tr(term.term, locale)
        ) : (
          <Link href={`/glossary/${term.slug}`} className="hover:text-primary">
            {tr(term.term, locale)}
          </Link>
        )}
        {english && (
          <span lang="en" className="ml-2 font-sans text-base font-normal text-muted">
            — {english}
          </span>
        )}
      </H>
      <p className="max-w-lesson">{tr(term.definition, locale)}</p>
      {term.formula && (
        <p className="self-start rounded border border-line px-4 py-1 font-mono text-code text-quantum">{term.formula}</p>
      )}
      {disciplineSlug && linked.length > 0 && (
        <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <span className="text-label uppercase text-muted">{t("lessons")}</span>
          {linked.map((l) => (
            <Link
              key={l.slug}
              href={`/disciplines/${disciplineSlug}/lessons/${l.slug}`}
              className="text-primary hover:underline"
              title={tr(l.title, locale)}
            >
              {t("lesson", { number: l.number })}
            </Link>
          ))}
        </p>
      )}
    </article>
  );
}
