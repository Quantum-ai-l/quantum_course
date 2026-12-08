import { useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";
import type { CatalogItem } from "@/lib/content";

const LANG_LABEL = { kk: "ҚАЗ", ru: "РУС", en: "ENG" } as const;

/** Карточка курса на главной (ТЗ фронтенда, 5.0б): рамка 1 px, без тени и обложки. */
export function CourseCard({ course }: { course: CatalogItem }) {
  const c = useTranslations("catalog");
  const t = useTranslations("home");

  const meta = [
    c("lessons", { count: course.lessons_count }),
    course.level ? t(`level.${course.level}`) : null,
    course.languages.map((l) => LANG_LABEL[l]).join(" "),
    course.uses_spinq ? "SpinQ" : null,
  ].filter(Boolean);

  return (
    <Link
      href={`/disciplines/${course.slug}`}
      className="group flex h-full flex-col gap-2 rounded border border-line bg-white p-6 hover:border-primary"
    >
      <span className="font-mono text-code text-muted">{course.code}</span>
      <span className="font-serif text-h4 font-semibold text-ink group-hover:text-primary">{course.title}</span>
      {course.authors && course.authors.length > 0 && <span className="text-muted">{course.authors.join(", ")}</span>}
      <span className="mt-auto pt-4 font-mono text-code text-muted">{meta.join(" · ")}</span>
    </Link>
  );
}
