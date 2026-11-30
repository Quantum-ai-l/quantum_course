import type { Metadata } from "next";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { EmptyState } from "@/components/ui/EmptyState";
import { LinkButton } from "@/components/ui/LinkButton";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Link } from "@/i18n/routing";
import { getMyCircuits } from "@/lib/demo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "app.nav" });
  return { title: `${t("circuits")} · QazQuantum` };
}

/** Сохранённые схемы пользователя: открываются в конструкторе по ссылке /composer/[id]. */
export default async function MyCircuitsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("app.circuits");
  const format = await getFormatter();
  const circuits = await getMyCircuits();

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <SectionHeading level={1} title={t("title")} />
        <LinkButton href="/composer">{t("new")}</LinkButton>
      </div>
      {circuits.length === 0 ? (
        <EmptyState title={t("emptyTitle")} text={t("emptyText")} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-line text-label uppercase text-muted">
                <th scope="col" className="py-2 pr-4 font-medium">{t("name")}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t("qubits")}</th>
                <th scope="col" className="py-2 pr-4 font-medium">{t("gates")}</th>
                <th scope="col" className="py-2 font-medium">{t("updated")}</th>
              </tr>
            </thead>
            <tbody>
              {circuits.map((c) => (
                <tr key={c.id} className="border-b border-line">
                  <th scope="row" className="py-4 pr-4 font-medium">
                    <Link href={`/composer/${c.id}`} className="text-ink hover:text-primary">{c.title}</Link>
                  </th>
                  <td className="py-4 pr-4 font-mono text-code">{c.numQubits}</td>
                  <td className="py-4 pr-4 font-mono text-code">{c.gates}</td>
                  <td className="py-4 font-mono text-code text-muted">
                    {format.dateTime(new Date(c.updatedAt), { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Almaty" })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
