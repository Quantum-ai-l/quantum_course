import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { TaskEditor } from "@/components/admin/TaskEditor";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.nav" });
  return { title: `${t("disciplines")} · QazQuantum` };
}

/** Редактор контрольного задания модуля (ТЗ фронтенда, 5.7). */
export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return <TaskEditor key={id} id={id} />;
}
