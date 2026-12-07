/** Настольный ЯМР-компьютер SpinQ тонкими линиями: корпус, магнит с образцом, панель. */
export function SpinqDevice({ title, className = "" }: { title?: string; className?: string }) {
  return (
    <svg viewBox="0 0 480 300" className={className} role={title ? "img" : undefined} aria-hidden={title ? undefined : true}>
      {title && <title>{title}</title>}
      <g fill="none" strokeWidth="1.5" className="stroke-ink">
        <rect x="40" y="40" width="400" height="200" rx="4" />
        <line x1="40" y1="210" x2="440" y2="210" />
        <rect x="64" y="64" width="176" height="122" />
        <line x1="76" y1="84" x2="180" y2="84" className="stroke-line" />
        <line x1="76" y1="96" x2="150" y2="96" className="stroke-line" />
        <circle cx="340" cy="125" r="62" />
        <circle cx="340" cy="125" r="40" strokeDasharray="3 4" />
        <rect x="330" y="90" width="20" height="70" rx="4" className="stroke-primary" />
        <line x1="268" y1="125" x2="278" y2="125" />
        <line x1="402" y1="125" x2="412" y2="125" />
        <line x1="340" y1="53" x2="340" y2="63" />
        <line x1="340" y1="187" x2="340" y2="197" />
        <line x1="80" y1="240" x2="80" y2="262" />
        <line x1="400" y1="240" x2="400" y2="262" />
        <line x1="60" y1="262" x2="420" y2="262" />
        {/* сигнал спада свободной индукции */}
        <path d="M76 150 q8 -26 16 0 t16 0 t14 0 t12 0 t10 0 t8 0 t8 0 t6 0 t6 0 t6 0 t6 0 t6 0" className="stroke-primary" />
      </g>
      <g className="fill-muted font-mono" fontSize="11">
        <text x="76" y="118">SpinQ · NMR</text>
        <text x="76" y="134">¹H  ³¹P</text>
      </g>
    </svg>
  );
}
