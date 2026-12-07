import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LessonEditor } from "@/components/admin/LessonEditor";
import { getTermsApi } from "@/lib/content";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.nav" });
  return { title: `${t("disciplines")} · QazQuantum` };
}

/** Редактор занятия: термины глоссария для выбора и проверки — на трёх языках. */
export default async function Page({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  // Глоссарий — из API: те же термины, что проверяет сервер при сохранении
  const list = async (l: "kk" | "ru" | "en") =>
    (await getTermsApi(l)).map((x) => ({ slug: x.slug, term: x.term, definition: x.definition }));
  const terms = { kk: await list("kk"), ru: await list("ru"), en: await list("en") };
  // Подписи выносок для предпросмотра — на языке вкладки содержимого
  const labels = async (l: "kk" | "ru" | "en") => {
    const t = await getTranslations({ locale: l, namespace: "lesson.callout" });
    return Object.fromEntries(["goals", "analogy", "note", "try", "remember"].map((k) => [k, t(k)]));
  };
  const calloutLabels = { kk: await labels("kk"), ru: await labels("ru"), en: await labels("en") };
  return <LessonEditor key={id} id={id} terms={terms} calloutLabels={calloutLabels} />;
}
