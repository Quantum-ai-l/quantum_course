import type { CircuitDef, CircuitOp } from "@/lib/demo";

/**
 * Просмотр схемы (только чтение) по JSON-формату circuits.definition (ТЗ фронтенда, 4.3).
 * Линии кубитов, вентили — квадраты с подписью, CNOT — точка управления и ⊕, измерение — шкала.
 * Тонкие линии чернилами; без цвета, кроме синего у управления, — как в спецификации.
 */

const COL = 64; // ширина колонки
const ROW = 56; // шаг между кубитами
const LEFT = 56; // место под подписи q0, q1…
const BOX = 36;

const LABEL: Record<string, string> = {
  h: "H", x: "X", y: "Y", z: "Z", s: "S", t: "T", sdg: "S†", tdg: "T†",
  rx: "RX", ry: "RY", rz: "RZ", id: "I",
};

function Gate({ op, x, y }: { op: CircuitOp; x: number; y: (q: number) => number }) {
  const t = op.targets[0]!;
  const cy = y(t);

  if (op.gate === "measure") {
    return (
      <>
        {op.targets.map((q) => (
          <g key={q}>
            <rect x={x - BOX / 2} y={y(q) - BOX / 2} width={BOX} height={BOX} rx="2" className="fill-white stroke-ink" />
            <path d={`M${x - 11} ${y(q) + 7} A 12 12 0 0 1 ${x + 11} ${y(q) + 7}`} fill="none" className="stroke-ink" />
            <line x1={x} y1={y(q) + 7} x2={x + 8} y2={y(q) - 9} className="stroke-ink" />
          </g>
        ))}
      </>
    );
  }

  if ((op.gate === "cx" || op.gate === "cz" || op.gate === "ccx") && op.controls?.length) {
    const all = [...op.controls, ...op.targets];
    const top = Math.min(...all.map(y));
    const bottom = Math.max(...all.map(y));
    return (
      <g>
        <line x1={x} y1={top} x2={x} y2={bottom} className="stroke-ink" />
        {op.controls.map((c) => (
          <circle key={c} cx={x} cy={y(c)} r="5" className="fill-primary" />
        ))}
        {op.gate === "cz" ? (
          <circle cx={x} cy={cy} r="5" className="fill-primary" />
        ) : (
          <g>
            <circle cx={x} cy={cy} r="12" className="fill-white stroke-ink" />
            <line x1={x - 12} y1={cy} x2={x + 12} y2={cy} className="stroke-ink" />
            <line x1={x} y1={cy - 12} x2={x} y2={cy + 12} className="stroke-ink" />
          </g>
        )}
      </g>
    );
  }

  const label = LABEL[op.gate] ?? op.gate.toUpperCase();
  return (
    <g>
      <rect x={x - BOX / 2} y={cy - BOX / 2} width={BOX} height={BOX} rx="2" className="fill-white stroke-ink" />
      <text x={x} y={cy + 5} textAnchor="middle" fontSize={label.length > 1 ? 12 : 14} className="fill-ink font-mono">
        {label}
      </text>
    </g>
  );
}

export function CircuitView({ circuit, title }: { circuit: CircuitDef; title: string }) {
  const cols = circuit.layout.columns;
  const width = LEFT + cols.length * COL + 40;
  const height = circuit.num_qubits * ROW + 8;
  const y = (q: number) => 32 + q * ROW;
  const x = (col: number) => LEFT + COL / 2 + col * COL;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="h-auto max-w-full" role="img" aria-label={title}>
      <title>{title}</title>
      <g strokeWidth="1.5">
        {Array.from({ length: circuit.num_qubits }, (_, q) => (
          <g key={q}>
            <text x="4" y={y(q) + 5} fontSize="14" className="fill-muted font-mono">
              q{q}
            </text>
            <line x1={LEFT - 12} y1={y(q)} x2={width - 8} y2={y(q)} className="stroke-ink" />
          </g>
        ))}
        {cols.map((ops, c) =>
          ops.map((i) => <Gate key={`${c}-${i}`} op={circuit.ops[i]!} x={x(c)} y={y} />),
        )}
      </g>
    </svg>
  );
}
