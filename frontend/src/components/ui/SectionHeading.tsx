/** Подпись раздела 12 px прописными и заголовок под ней. */
export function SectionHeading({
  label,
  title,
  id,
  level = 2,
}: {
  label?: string;
  title: string;
  id?: string;
  level?: 1 | 2;
}) {
  const H = level === 1 ? "h1" : "h2";
  return (
    <div className="flex flex-col gap-2">
      {label && <p className="text-label uppercase text-muted">{label}</p>}
      <H id={id} className={level === 1 ? "text-h2" : "text-h3"}>
        {title}
      </H>
    </div>
  );
}
