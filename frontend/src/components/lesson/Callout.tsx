import { Bookmark, Lightbulb, ListChecks, NotebookPen, Target } from "lucide-react";
import { getTranslations } from "next-intl/server";

export type CalloutKind = "goals" | "analogy" | "note" | "try" | "remember";

/**
 * Блоки «Цели», «Аналогия», «Примечание», «Попробуйте», «Запомнить» (ТЗ фронтенда, 4.3):
 * левая линия 2 px своего цвета и заголовок с иконкой. Фиолетовый — только у аналогии,
 * как в спецификации экрана 7; фон серый у аналогии и «Попробуйте».
 */
const LOOK: Record<CalloutKind, { line: string; bg: string; Icon: typeof Target }> = {
  goals: { line: "border-primary", bg: "", Icon: Target },
  analogy: { line: "border-quantum", bg: "bg-surface", Icon: Lightbulb },
  note: { line: "border-muted", bg: "", Icon: NotebookPen },
  try: { line: "border-primary", bg: "bg-surface", Icon: ListChecks },
  remember: { line: "border-ink", bg: "", Icon: Bookmark },
};

export async function Callout({ kind, children }: { kind: CalloutKind; children: React.ReactNode }) {
  const t = await getTranslations("lesson.callout");
  const { line, bg, Icon } = LOOK[kind] ?? LOOK.note;
  return (
    <aside className={`callout my-6 border-l-2 ${line} ${bg} px-6 py-4`} aria-label={t(kind)}>
      <p className="mb-2 flex items-center gap-2 text-label font-medium uppercase text-ink">
        <Icon aria-hidden="true" size={16} strokeWidth={1.5} />
        {t(kind)}
      </p>
      <div className="callout-body">{children}</div>
    </aside>
  );
}
