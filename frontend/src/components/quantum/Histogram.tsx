/**
 * Гистограмма результатов (ТЗ фронтенда, 4.3): SVG, тонкие синие столбцы, подписи исходов
 * моноширинным шрифтом, значения над столбцами; таблица-дубль для экранных чтецов.
 * Значения — уже доли от 0 до 1 или отсчёты; подпись значения формирует вызывающий.
 */
export function Histogram({
  data,
  format,
  caption,
  maxBars = 32,
}: {
  data: Record<string, number>;
  format: (v: number) => string;
  caption: string;
  maxBars?: number;
}) {
  const entries = Object.entries(data)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, maxBars);
  const max = Math.max(...entries.map(([, v]) => v), 1e-9);
  const bar = 24;
  const gap = entries.length > 8 ? 12 : 24;
  const width = Math.max(240, entries.length * (bar + gap) + gap);
  const H = 160;
  const labelLen = entries[0]?.[0].length ?? 1;
  const rotate = labelLen * entries.length > 40;

  return (
    <figure className="flex flex-col gap-2">
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${H + (rotate ? 56 : 40)}`} width={width} className="h-auto max-w-full" aria-hidden="true">
          <line x1="0" y1={H} x2={width} y2={H} strokeWidth="1" className="stroke-line" />
          {entries.map(([key, v], i) => {
            const x = gap + i * (bar + gap);
            const h = Math.max(1, (v / max) * (H - 24));
            return (
              <g key={key}>
                <rect x={x} y={H - h} width={bar} height={h} className="fill-primary" />
                <text x={x + bar / 2} y={H - h - 6} textAnchor="middle" fontSize="11" className="fill-ink font-mono">
                  {format(v)}
                </text>
                <text
                  x={x + bar / 2}
                  y={H + 18}
                  textAnchor={rotate ? "end" : "middle"}
                  fontSize="12"
                  transform={rotate ? `rotate(-45 ${x + bar / 2} ${H + 18})` : undefined}
                  className="fill-muted font-mono"
                >
                  {key}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <figcaption className="font-mono text-label text-muted">{caption}</figcaption>
      <table className="sr-only">
        <caption>{caption}</caption>
        <tbody>
          {entries.map(([key, v]) => (
            <tr key={key}>
              <th scope="row">{key}</th>
              <td>{format(v)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
