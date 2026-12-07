import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { DisciplineEditor } from "@/components/admin/DisciplineEditor";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.nav" });
  return { title: `${t("disciplines")} · QazQuantum` };
}

export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return <DisciplineEditor key={id} id={id} />;
}
