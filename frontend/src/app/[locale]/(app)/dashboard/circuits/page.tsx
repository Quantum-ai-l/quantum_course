import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { MyCircuits } from "@/components/app/MyCircuits";
import { getMyCircuitList } from "@/lib/content";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "app.nav" });
  return { title: `${t("circuits")} · QazQuantum` };
}

/** Сохранённые схемы пользователя (GET /circuits): открываются в конструкторе по ссылке /composer/[id]. */
export default async function MyCircuitsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <MyCircuits circuits={await getMyCircuitList()} />;
}
