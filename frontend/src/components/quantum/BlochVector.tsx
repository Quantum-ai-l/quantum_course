/**
 * Сфера Блоха для одного кубита (ТЗ фронтенда, 4.3): 2D-проекция в SVG без WebGL,
 * вектор синим, подписи |0⟩, |1⟩, |+⟩; координаты x, y, z текстом под рисунком.
 * Проекция: ось x — к зрителю влево-вниз, y — вправо, z — вверх.
 *
 * Длина вектора |r| ≤ 1: 1 — чистое состояние, меньше 1 — смешанное (кубит запутан
 * с другими), 0 — полностью смешанное: тогда в центре рисуется точка и пишется пояснение,
 * чтобы пустая сфера не выглядела как ошибка.
 */
export function BlochVector({
  x,
  y,
  z,
  label,
  notes,
}: {
  x: number;
  y: number;
  z: number;
  label: string;
  notes: { pure: string; mixed: string; maximallyMixed: string };
}) {
  const R = 64;
  const cx = 90;
  const cy = 84;
  // косоугольная проекция: x уходит вниз-влево под 30° с укорочением 0.5
  const px = cx + y * R - x * R * 0.5 * Math.cos(Math.PI / 6);
  const py = cy - z * R + x * R * 0.5 * Math.sin(Math.PI / 6);
  const len = Math.sqrt(x * x + y * y + z * z);
  const f = (v: number) => (Math.abs(v) < 5e-4 ? "0.00" : v.toFixed(2));
  const note = len > 0.999 ? notes.pure : len < 0.01 ? notes.maximallyMixed : notes.mixed;

  return (
    <figure className="flex flex-col items-center gap-1">
      <svg viewBox="0 0 180 176" width="180" height="176" role="img" aria-label={`${label}: x ${f(x)}, y ${f(y)}, z ${f(z)}, |r| ${f(len)}, ${note}`}>
        <g fill="none" strokeWidth="1" className="stroke-ink">
          <circle cx={cx} cy={cy} r={R} strokeDasharray="3 3" />
          <ellipse cx={cx} cy={cy} rx={R} ry={R * 0.28} className="stroke-line" />
          <line x1={cx} y1={cy - R - 8} x2={cx} y2={cy + R + 8} className="stroke-line" />
          <line x1={cx - R - 8} y1={cy} x2={cx + R + 8} y2={cy} className="stroke-line" />
          <line x1={cx + 36} y1={cy - 21} x2={cx - 36} y2={cy + 21} className="stroke-line" />
        </g>
        {len >= 0.01 ? (
          <>
            <line x1={cx} y1={cy} x2={px} y2={py} strokeWidth="2" className="stroke-primary" />
            <circle cx={px} cy={py} r="3.5" className="fill-primary" />
          </>
        ) : (
          <circle cx={cx} cy={cy} r="3.5" className="fill-primary" />
        )}
        <g fontSize="11" className="fill-muted font-mono">
          <text x={cx + 6} y={cy - R - 2}>|0⟩</text>
          <text x={cx + 6} y={cy + R + 12}>|1⟩</text>
          <text x={cx - 58} y={cy + 36}>|+⟩</text>
        </g>
      </svg>
      <figcaption className="flex flex-col items-center text-center font-mono text-label">
        <span className="text-ink">{label}</span>
        <span className="text-muted">
          x {f(x)} · y {f(y)} · z {f(z)}
        </span>
        <span className="text-muted">
          |r| = {f(len)} · {note}
        </span>
      </figcaption>
    </figure>
  );
}
