/** Моноширинная метка с тонкой рамкой (не «таблетка»): Qiskit, PennyLane, устройство. */
export function Tag({ children, quantum = false }: { children: React.ReactNode; quantum?: boolean }) {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 font-mono text-label ${
        quantum ? "border-quantum text-quantum" : "border-line text-muted"
      }`}
    >
      {children}
    </span>
  );
}
