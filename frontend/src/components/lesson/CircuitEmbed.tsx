import { ArrowUpRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { CircuitView } from "@/components/quantum/CircuitView";
import { Link } from "@/i18n/routing";
import type { CircuitDef } from "@/lib/demo";

/** Схема в занятии: рамка, рисунок, подпись и «Открыть в конструкторе» (ТЗ фронтенда, 5.1). */
export async function CircuitEmbed({ id, circuit }: { id: string; circuit: { title: string; definition: CircuitDef } | undefined }) {
  const t = await getTranslations("lesson");
  if (!circuit) return null;
  return (
    <figure className="my-6 flex flex-col gap-4 rounded border border-line p-6">
      <div className="overflow-x-auto">
        <CircuitView circuit={circuit.definition} title={circuit.title} />
      </div>
      <figcaption className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-4">
        <span className="font-mono text-label text-muted">{circuit.title}</span>
        <Link
          href={{ pathname: "/composer", query: { circuit: id } }}
          className="inline-flex items-center gap-1 text-label uppercase text-primary hover:underline print:hidden"
        >
          {t("openInComposer")} <ArrowUpRight aria-hidden="true" size={14} strokeWidth={1.5} />
        </Link>
      </figcaption>
    </figure>
  );
}
