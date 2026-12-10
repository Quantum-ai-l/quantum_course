import { useTranslations } from "next-intl";
import { Link } from "@/i18n/routing";
import type { CatalogItem } from "@/lib/content";
import { CourseCover } from "./CourseCover";

const LANG_LABEL = { kk: "ҚАЗ", ru: "РУС", en: "ENG" } as const;

/**
 * Карточка курса (ТЗ фронтенда, 5.0б и 5.0г): рамка 1 px, без тени.
 * compact — главная (миниатюра слева, без кода и авторов); full — каталог (обложка сверху с плашкой кода).
 */
export function CourseCard({ course, variant = "full" }: { course: CatalogItem; variant?: "compact" | "full" }) {
  const c = useTranslations("catalog");
  const t = useTranslations("home");

  const meta = [
    c("lessons", { count: course.lessons_count }),
    course.level ? t(`level.${course.level}`) : null,
    course.languages.map((l) => LANG_LABEL[l]).join(" "),
    course.uses_spinq ? "SpinQ" : null,
  ].filter(Boolean);

  if (variant === "compact") {
    return (
      <Link
        href={`/disciplines/${course.slug}`}
        className="group flex h-full items-start gap-4 rounded border border-line bg-white p-2 hover:border-primary"
      >
        <CourseCover code={course.code} coverUrl={course.cover_url} sizes="128px" className="w-[128px] shrink-0 rounded-sm" />
        <span className="flex min-w-0 flex-col gap-1">
          <span className="line-clamp-2 font-serif text-base font-semibold text-ink group-hover:text-primary">{course.title}</span>
          <span className="font-mono text-label text-muted">{meta.join(" · ")}</span>
        </span>
      </Link>
    );
  }

  return (
    <Link
      href={`/disciplines/${course.slug}`}
      className="group flex h-full flex-col overflow-hidden rounded border border-line bg-white hover:border-primary"
    >
      <CourseCover
        code={course.code}
        coverUrl={course.cover_url}
        sizes="(min-width: 1024px) 384px, (min-width: 768px) 50vw, 100vw"
        codeBadge
        className="border-b border-line"
      />
      <span className="flex flex-1 flex-col gap-2 p-6">
        <span className="font-serif text-h4 font-semibold text-ink group-hover:text-primary">{course.title}</span>
        {course.authors && course.authors.length > 0 && <span className="text-muted">{course.authors.join(", ")}</span>}
        <span className="mt-auto pt-4 font-mono text-code text-muted">{meta.join(" · ")}</span>
      </span>
    </Link>
  );
}
