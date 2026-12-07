/**
 * Сфера Блоха тонкими линиями: оси, экватор, вектор состояния синим, |ψ⟩ фиолетовым.
 * Статичная иллюстрация для главной и занятий; интерактивная версия — в конструкторе.
 */
export function BlochSphere({ title, className = "" }: { title?: string; className?: string }) {
  const cx = 200;
  const cy = 200;
  const r = 140;
  return (
    <svg viewBox="0 0 400 400" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      <g fill="none" strokeWidth="1.5" className="stroke-ink">
        <circle cx={cx} cy={cy} r={r} strokeDasharray="3 4" />
        {/* экватор: передняя половина сплошная, задняя пунктиром */}
        <path d={`M${cx - r} ${cy} A ${r} 42 0 0 0 ${cx + r} ${cy}`} />
        <path d={`M${cx - r} ${cy} A ${r} 42 0 0 1 ${cx + r} ${cy}`} strokeDasharray="3 4" className="stroke-muted" />
        {/* оси */}
        <line x1={cx} y1={cy + r + 20} x2={cx} y2={cy - r - 24} />
        <path d={`M${cx - 4} ${cy - r - 16} L${cx} ${cy - r - 26} L${cx + 4} ${cy - r - 16}`} />
        <line x1={cx} y1={cy} x2={cx + r + 26} y2={cy} />
        <path d={`M${cx + r + 18} ${cy - 4} L${cx + r + 28} ${cy} L${cx + r + 18} ${cy + 4}`} />
        <line x1={cx} y1={cy} x2={cx - 96} y2={cy + 76} />
        {/* проекция вектора */}
        <line x1={cx + 72} y1={cy - 88} x2={cx + 72} y2={cy + 22} strokeDasharray="2 4" className="stroke-muted" />
        <line x1={cx} y1={cy} x2={cx + 72} y2={cy + 22} strokeDasharray="2 4" className="stroke-muted" />
      </g>
      {/* угол θ */}
      <path d={`M${cx} ${cy - 44} A 44 44 0 0 1 ${cx + 28} ${cy - 34}`} fill="none" strokeWidth="1.5" className="stroke-quantum" />
      {/* вектор состояния */}
      <line x1={cx} y1={cy} x2={cx + 72} y2={cy - 88} strokeWidth="2" className="stroke-primary" />
      <circle cx={cx + 72} cy={cy - 88} r="4" className="fill-primary" />
      <g className="fill-ink font-mono" fontSize="14">
        <text x={cx + 10} y={cy - r - 12}>|0⟩</text>
        <text x={cx + 10} y={cy + r + 18}>|1⟩</text>
        <text x={cx + r + 6} y={cy + 22}>y</text>
        <text x={cx - 118} y={cy + 92}>x  |+⟩</text>
      </g>
      <g className="fill-quantum font-mono" fontSize="14">
        <text x={cx + 82} y={cy - 92}>|ψ⟩</text>
        <text x={cx + 14} y={cy - 50}>θ</text>
      </g>
    </svg>
  );
}
