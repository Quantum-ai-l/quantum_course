import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CourseRow } from "@/components/app/CourseRow";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkButton } from "@/components/ui/LinkButton";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { getDashboard } from "@/lib/content";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "app.nav" });
  return { title: `${t("courses")} · QazQuantum` };
}

export default async function MyCoursesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("app.courses");
  const d = await getTranslations("app.dashboard");
  const all = (await getDashboard(locale))?.courses ?? [];
  const courses = all.filter((c) => c.status !== "dropped");
  const postponed = all.filter((c) => c.status === "dropped");

  return (
    <>
      <SectionHeading level={1} title={t("title")} />
      {courses.length === 0 ? (
        <EmptyState title={d("emptyTitle")} text={d("emptyText")}>
          <LinkButton href="/disciplines">{d("emptyAction")}</LinkButton>
        </EmptyState>
      ) : (
        <ul className="border-t border-line">
          {courses.map((c) => (
            <li key={c.discipline.slug} className="border-b border-line">
              <CourseRow course={c} withActions />
            </li>
          ))}
        </ul>
      )}
      {/* Отложенные — свёрнутым списком ниже, с «Вернуться к курсу» */}
      {postponed.length > 0 && (
        <details className="rounded border border-line">
          <summary className="cursor-pointer px-4 py-4 font-medium text-ink">
            {t("postponedTitle")} <span className="font-mono text-code text-muted">({postponed.length})</span>
          </summary>
          <ul className="border-t border-line px-4">
            {postponed.map((c) => (
              <li key={c.discipline.slug} className="border-b border-line last:border-b-0">
                <CourseRow course={c} withActions />
              </li>
            ))}
          </ul>
        </details>
      )}
      {courses.length > 0 && (
        <div className="flex flex-wrap items-center gap-4">
          <p className="text-muted">{t("more")}</p>
          <LinkButton href="/disciplines" variant="secondary">
            {d("emptyAction")}
          </LinkButton>
        </div>
      )}
    </>
  );
}
