import { Histogram } from "./Histogram";

/** Симулятор против устройства (ТЗ фронтенда, 4.3): две диаграммы рядом, подписи текстом. */
export function HistogramCompare({
  left,
  right,
  leftTitle,
  rightTitle,
}: {
  left: Record<string, number>;
  right: Record<string, number>;
  leftTitle: string;
  rightTitle: string;
}) {
  // Общий набор исходов, чтобы столбцы стояли друг напротив друга
  const keys = [...new Set([...Object.keys(left), ...Object.keys(right)])];
  const fill = (d: Record<string, number>) => Object.fromEntries(keys.map((k) => [k, d[k] ?? 0]));
  const panes: [string, Record<string, number>][] = [
    [leftTitle, fill(left)],
    [rightTitle, fill(right)],
  ];
  return (
    <div className="grid gap-6 md:grid-cols-2">
      {panes.map(([title, data]) => (
        <div key={title} className="flex flex-col gap-2 rounded border border-line p-4">
          <p className="font-medium text-ink">{title}</p>
          <Histogram data={data} format={(v) => v.toFixed(3)} caption={title} />
        </div>
      ))}
    </div>
  );
}
