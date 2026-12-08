import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { Composer } from "@/components/composer/Composer";
import { fromDefinition } from "@/lib/circuit/model";
import { getSavedCircuit } from "@/lib/content";
import { UUID_RE } from "@/lib/circuit/saving";

type Params = Promise<{ locale: string; circuitId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { circuitId } = await params;
  const found = UUID_RE.test(circuitId) ? await getSavedCircuit(circuitId) : null;
  return found ? { title: `${found.title} · QazQuantum` } : {};
}

/** Сохранённая схема по ссылке /composer/[id] (экран 9). */
export default async function SavedCircuitPage({ params }: { params: Params }) {
  const { locale, circuitId } = await params;
  setRequestLocale(locale);
  const found = UUID_RE.test(circuitId) ? await getSavedCircuit(circuitId) : null;
  if (!found) notFound();
  return <Composer key={circuitId} initial={fromDefinition(found.definition)} initialTitle={found.title} id={found.id} editable={found.editable} />;
}
