/** Вектор состояния (ТЗ фронтенда, 4.3): исход, амплитуда a + bi, вероятность, фаза. */
export function StatevectorTable({
  statevector,
  numQubits,
  labels,
}: {
  statevector: [number, number][];
  numQubits: number;
  labels: { outcome: string; amplitude: string; probability: string; phase: string; caption: string };
}) {
  const fmt = (x: number) => (Math.abs(x) < 5e-5 ? "0" : x.toFixed(4).replace(/0+$/, "").replace(/\.$/, ""));
  const rows = statevector
    .map(([re, im], i) => ({ i, re, im, p: re * re + im * im }))
    .filter((r) => r.p > 1e-10);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left font-mono text-code">
        <caption className="sr-only">{labels.caption}</caption>
        <thead>
          <tr className="border-b border-line font-sans text-label uppercase text-muted">
            <th scope="col" className="py-2 pr-4 font-medium">{labels.outcome}</th>
            <th scope="col" className="py-2 pr-4 font-medium">{labels.amplitude}</th>
            <th scope="col" className="py-2 pr-4 font-medium">{labels.probability}</th>
            <th scope="col" className="py-2 font-medium">{labels.phase}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.i} className="border-b border-line">
              <th scope="row" className="py-2 pr-4 font-normal text-quantum">|{r.i.toString(2).padStart(numQubits, "0")}⟩</th>
              <td className="py-2 pr-4">
                {fmt(r.re)} {r.im < 0 ? "−" : "+"} {fmt(Math.abs(r.im))}i
              </td>
              <td className="py-2 pr-4">{fmt(r.p)}</td>
              <td className="py-2">{fmt(Math.atan2(r.im, r.re))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
