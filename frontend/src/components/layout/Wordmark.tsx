import { Link } from "@/i18n/routing";

/** Знак «QazQuantum» и подпись лаборатории под ним. */
export function Wordmark({ inverted = false }: { inverted?: boolean }) {
  return (
    <Link href="/" className="flex shrink-0 flex-col whitespace-nowrap leading-none">
      <span className={`font-serif text-h4 font-semibold ${inverted ? "text-white" : "text-ink"}`}>
        QazQuantum
      </span>
      <span className={`font-mono text-label uppercase ${inverted ? "text-white opacity-80" : "text-quantum"}`}>
        SpinQ Quantum Lab
      </span>
    </Link>
  );
}
