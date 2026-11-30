import { Atom } from "lucide-react";

/** Пустое состояние: тонкая иконка, заголовок, пояснение и одно действие (ТЗ, 4.2). */
export function EmptyState({ title, text, children }: { title: string; text?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-4 rounded border border-line p-6 md:p-12">
      <Atom aria-hidden="true" size={32} strokeWidth={1.5} className="text-muted" />
      <p className="font-serif text-h4 font-semibold text-ink">{title}</p>
      {text && <p className="max-w-lesson text-muted">{text}</p>}
      {children}
    </div>
  );
}
