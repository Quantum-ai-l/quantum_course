import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Composer } from "@/components/composer/Composer";
import { fromDefinition } from "@/lib/circuit/model";
import { getSavedCircuit } from "@/lib/content";
import { UUID_RE } from "@/lib/circuit/saving";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "nav" });
  return { title: `${t("composer")} · QazQuantum` };
}

/**
 * Конструктор схем (экран 9), доступен всем; сохранение — после входа.
 * ?circuit=<id> — схема из занятия («Открыть в конструкторе») или своя; берётся из GET /circuits/{id}.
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
  if (id && !UUID_RE.test(id)) notFound();
  const found = id ? await getSavedCircuit(id) : null;
  if (id && !found) notFound();
  return (
    <Composer
      key={id ?? "draft"}
      initial={found ? fromDefinition(found.definition) : null}
      initialTitle={found?.title ?? null}
      id={found?.id ?? null}
      editable={found?.editable ?? false}
    />
  );
}
