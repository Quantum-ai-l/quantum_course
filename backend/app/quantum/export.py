"""Экспорт схемы в код: Qiskit, PennyLane, OpenQASM 3 (ТЗ бэкенда, 6.4).

Текст построчно совпадает с браузерным генератором frontend/src/lib/circuit/export.ts;
при правке одного нужно править и другой (тесты сверяют образцы).
"""

import math
from typing import Literal

from app.quantum.schema import CircuitDefinition

ExportFormat = Literal["qiskit", "pennylane", "qasm3"]

_PL = {
    "h": "Hadamard", "x": "PauliX", "y": "PauliY", "z": "PauliZ", "s": "S", "t": "T",
    "sx": "SX", "id": "Identity", "rx": "RX", "ry": "RY", "rz": "RZ", "p": "PhaseShift",
    "cx": "CNOT", "cz": "CZ", "swap": "SWAP", "ccx": "Toffoli",
}  # fmt: skip


def _js_round(x: float) -> int:
    """Math.round из JavaScript: половинки вверх."""
    return math.floor(x + 0.5)


def _num(x: float) -> str:
    """Число как String(x) в JavaScript: целые без «.0»."""
    return str(int(x)) if x == int(x) and abs(x) < 1e15 else repr(x)


def format_angle(rad: float) -> str:
    """formatAngle(rad, "pi") из angle.ts: кратные π/12 через pi, остальное — числом."""
    ratio = rad / math.pi
    for den in (1, 2, 3, 4, 6, 8, 12):
        num = _js_round(ratio * den)
        if abs(ratio * den - num) < 1e-9:
            if num == 0:
                return "0"
            sign = "-" if num < 0 else ""
            n = abs(num)
            top = "pi" if n == 1 else f"{n}*pi"
            return f"{sign}{top}" if den == 1 else f"{sign}{top}/{den}"
    return _num(_js_round(rad * 1e6) / 1e6)


def _angle(p: float) -> str:
    return format_angle(p).replace("*", " * ")


def _uses_pi(defn: CircuitDefinition) -> bool:
    return any("pi" in _angle(p) for o in defn.ops for p in o.params)


def _measured(defn: CircuitDefinition) -> list[int]:
    return sorted({q for o in defn.ops if o.gate == "measure" for q in o.targets})


def _join(items: list[int]) -> str:
    return ", ".join(str(i) for i in items)


def to_qiskit(defn: CircuitDefinition, shots: int = 1024) -> str:
    lines: list[str] = []
    if _uses_pi(defn):
        lines += ["from math import pi", ""]
    lines += ["from qiskit import QuantumCircuit", "from qiskit_aer import AerSimulator", ""]
    lines.append(f"qc = QuantumCircuit({defn.num_qubits}, {defn.num_clbits})")
    for o in defn.ops:
        if o.gate == "measure":
            cl = o.clbits if o.clbits is not None else o.targets
            if len(o.targets) == 1:
                lines.append(f"qc.measure({o.targets[0]}, {cl[0]})")
            else:
                lines.append(f"qc.measure([{_join(o.targets)}], [{_join(cl)}])")
        else:
            args = [*(_angle(p) for p in o.params), *map(str, o.controls), *map(str, o.targets)]
            lines.append(f"qc.{o.gate}({', '.join(args)})")
    lines.append("")
    if _measured(defn):
        lines += [
            f"counts = AerSimulator().run(qc, shots={shots}).result().get_counts()",
            "print(counts)",
        ]
    else:
        lines += [
            "from qiskit.quantum_info import Statevector",
            "",
            "print(Statevector(qc).probabilities_dict())",
        ]
    return "\n".join(lines)


def to_pennylane(defn: CircuitDefinition, shots: int = 1024) -> str:
    measured = _measured(defn)
    lines = ["import pennylane as qml"]
    if _uses_pi(defn):
        lines.append("from numpy import pi")
    shots_arg = f", shots={shots}" if measured else ""
    lines += [
        "",
        f'dev = qml.device("default.qubit", wires={defn.num_qubits}{shots_arg})',
        "",
        "@qml.qnode(dev)",
        "def circuit():",
    ]
    for o in defn.ops:
        if o.gate == "measure":
            continue
        wires = [*o.controls, *o.targets]
        w = f"wires={wires[0]}" if len(wires) == 1 else f"wires=[{_join(wires)}]"
        if o.gate in ("sdg", "tdg"):
            lines.append(f"    qml.adjoint(qml.{'S' if o.gate == 'sdg' else 'T'})({w})")
        else:
            name = _PL.get(o.gate, o.gate.upper())
            lines.append(f"    qml.{name}({', '.join([*(_angle(p) for p in o.params), w])})")
    # В PennyLane измерения — в конце, через возвращаемое значение
    ret = f"qml.counts(wires=[{_join(measured)}])" if measured else "qml.probs()"
    lines.append(f"    return {ret}")
    lines += ["", "print(circuit())"]
    return "\n".join(lines)


def to_qasm3(defn: CircuitDefinition) -> str:
    lines = [
        "OPENQASM 3.0;",
        'include "stdgates.inc";',
        "",
        f"qubit[{defn.num_qubits}] q;",
        f"bit[{defn.num_clbits}] c;",
        "",
    ]
    for o in defn.ops:
        if o.gate == "measure":
            for j, q in enumerate(o.targets):
                bit = o.clbits[j] if o.clbits is not None and j < len(o.clbits) else q
                lines.append(f"c[{bit}] = measure q[{q}];")
            continue
        params = [_angle(p) for p in o.params]
        qubits = ", ".join(f"q[{q}]" for q in [*o.controls, *o.targets])
        args = f"({', '.join(params)})" if params else ""
        lines.append(f"{o.gate}{args} {qubits};")
    return "\n".join(lines)


def export_circuit(defn: CircuitDefinition, fmt: ExportFormat, shots: int = 1024) -> str:
    if fmt == "qiskit":
        return to_qiskit(defn, shots)
    if fmt == "pennylane":
        return to_pennylane(defn, shots)
    return to_qasm3(defn)
