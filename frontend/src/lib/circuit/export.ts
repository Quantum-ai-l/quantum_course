import type { CircuitDef } from "@/lib/demo";
import { formatAngle } from "./angle";

/**
 * Экспорт схемы в код (ТЗ фронтенда, 5.3; ТЗ бэкенда, 6.4). Тот же код потом будет отдавать
 * GET /circuits/{id}/export; здесь — для мгновенного показа в конструкторе.
 */

export type ExportFormat = "qiskit" | "pennylane" | "qasm3";

const angle = (p: number) => formatAngle(p, "pi").replace(/\*/g, " * ");
const usesPi = (def: CircuitDef) => def.ops.some((o) => (o.params ?? []).some((p) => angle(p).includes("pi")));

function measuredQubits(def: CircuitDef) {
  const qs: number[] = [];
  def.ops.forEach((o) => o.gate === "measure" && o.targets.forEach((q) => qs.includes(q) || qs.push(q)));
  return qs.sort((a, b) => a - b);
}

export function toQiskit(def: CircuitDef, shots = 1024): string {
  const lines: string[] = [];
  if (usesPi(def)) lines.push("from math import pi", "");
  lines.push("from qiskit import QuantumCircuit", "from qiskit_aer import AerSimulator", "");
  lines.push(`qc = QuantumCircuit(${def.num_qubits}, ${def.num_clbits})`);
  for (const o of def.ops) {
    const args = [...(o.params ?? []).map(angle), ...(o.controls ?? []), ...o.targets];
    if (o.gate === "measure") {
      const cl = o.clbits ?? o.targets;
      lines.push(o.targets.length === 1 ? `qc.measure(${o.targets[0]}, ${cl[0]})` : `qc.measure([${o.targets.join(", ")}], [${cl.join(", ")}])`);
    } else {
      lines.push(`qc.${o.gate}(${args.join(", ")})`);
    }
  }
  lines.push("");
  if (measuredQubits(def).length) {
    lines.push(`counts = AerSimulator().run(qc, shots=${shots}).result().get_counts()`, "print(counts)");
  } else {
    lines.push("from qiskit.quantum_info import Statevector", "", "print(Statevector(qc).probabilities_dict())");
  }
  return lines.join("\n");
}

const PL: Record<string, string> = {
  h: "Hadamard", x: "PauliX", y: "PauliY", z: "PauliZ", s: "S", t: "T", sx: "SX", id: "Identity",
  rx: "RX", ry: "RY", rz: "RZ", p: "PhaseShift", cx: "CNOT", cz: "CZ", swap: "SWAP", ccx: "Toffoli",
};

export function toPennyLane(def: CircuitDef, shots = 1024): string {
  const measured = measuredQubits(def);
  const lines = ["import pennylane as qml"];
  if (usesPi(def)) lines.push("from numpy import pi");
  lines.push("", `dev = qml.device("default.qubit", wires=${def.num_qubits}${measured.length ? `, shots=${shots}` : ""})`, "", "@qml.qnode(dev)", "def circuit():");
  for (const o of def.ops) {
    if (o.gate === "measure") continue;
    const wires = [...(o.controls ?? []), ...o.targets];
    const w = wires.length === 1 ? `wires=${wires[0]}` : `wires=[${wires.join(", ")}]`;
    const params = (o.params ?? []).map(angle);
    if (o.gate === "sdg" || o.gate === "tdg") {
      lines.push(`    qml.adjoint(qml.${o.gate === "sdg" ? "S" : "T"})(${w})`);
    } else {
      lines.push(`    qml.${PL[o.gate] ?? o.gate.toUpperCase()}(${[...params, w].join(", ")})`);
    }
  }
  // В PennyLane измерения — в конце, через возвращаемое значение
  lines.push(measured.length ? `    return qml.counts(wires=[${measured.join(", ")}])` : "    return qml.probs()", "", "print(circuit())");
  return lines.join("\n");
}

export function toQasm3(def: CircuitDef): string {
  const lines = ["OPENQASM 3.0;", 'include "stdgates.inc";', "", `qubit[${def.num_qubits}] q;`, `bit[${def.num_clbits}] c;`, ""];
  for (const o of def.ops) {
    if (o.gate === "measure") {
      o.targets.forEach((q, j) => lines.push(`c[${o.clbits?.[j] ?? q}] = measure q[${q}];`));
      continue;
    }
    const params = (o.params ?? []).map(angle);
    const qubits = [...(o.controls ?? []), ...o.targets].map((q) => `q[${q}]`).join(", ");
    lines.push(`${o.gate}${params.length ? `(${params.join(", ")})` : ""} ${qubits};`);
  }
  return lines.join("\n");
}

export function exportCircuit(def: CircuitDef, format: ExportFormat, shots = 1024): string {
  if (format === "qiskit") return toQiskit(def, shots);
  if (format === "pennylane") return toPennyLane(def, shots);
  return toQasm3(def);
}
