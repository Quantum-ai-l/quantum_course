import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Composer } from "@/components/composer/Composer";
import { fromDefinition } from "@/lib/circuit/model";
import { getCircuit } from "@/lib/demo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "nav" });
  return { title: `${t("composer")} · QazQuantum` };
}

/**
 * Конструктор схем (экран 9), доступен всем; сохранение — после входа.
 * ?circuit=<id> — схема из занятия («Открыть в конструкторе»).
 */
export default async function ComposerPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ circuit?: string }>;
}) {
  const { locale } = await params;
  const { circuit: id } = await searchParams;
  setRequestLocale(locale);
  const found = id ? await getCircuit(id) : null;
  return (
    <Composer
      key={id ?? "draft"}
      initial={found ? fromDefinition(found.definition) : null}
      initialTitle={found?.title ?? null}
    />
  );
}
