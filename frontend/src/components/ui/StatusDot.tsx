/** Статус: цветная точка и текст рядом — цвет не единственный носитель смысла. */
const TONE = {
  muted: "text-muted",
  primary: "text-primary",
  ink: "text-ink",
  success: "text-success",
  danger: "text-danger",
} as const;

export function StatusDot({ tone, children }: { tone: keyof typeof TONE; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-2 ${TONE[tone]}`}>
      <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full bg-current" />
      <span>{children}</span>
    </span>
  );
}
