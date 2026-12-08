"""JSON схемы платформы -> QuantumCircuit Qiskit (ТЗ бэкенда, 6.3 п. 2)."""

from qiskit import QuantumCircuit

from app.quantum.schema import CircuitDefinition


def build_circuit(defn: CircuitDefinition, *, with_measure: bool = True) -> QuantumCircuit:
    """Схема должна быть уже проверена `validate_definition`.

    with_measure=False — без измерений: нужна для вектора состояния и матрицы плотности.
    """
    qc = QuantumCircuit(defn.num_qubits, defn.num_clbits)
    for op in defn.ops:
        t, c, p = op.targets, op.controls, op.params
        match op.gate:
            case "measure":
                if with_measure:
                    clbits = op.clbits if op.clbits is not None else t
                    qc.measure(t, clbits)
            case "reset":
                for q in t:
                    qc.reset(q)
            case "barrier":
                qc.barrier(*t)
            case "cx" | "cy" | "cz" | "ch":
                getattr(qc, op.gate)(c[0], t[0])
            case "ccx":
                qc.ccx(c[0], c[1], t[0])
            case "swap":
                qc.swap(t[0], t[1])
            case "cswap":
                qc.cswap(c[0], t[0], t[1])
            case "crx" | "cry" | "crz" | "cp":
                getattr(qc, op.gate)(p[0], c[0], t[0])
            case "rx" | "ry" | "rz" | "p":
                getattr(qc, op.gate)(p[0], t[0])
            case "u":
                qc.u(p[0], p[1], p[2], t[0])
            case _:  # id, x, y, z, h, s, sdg, t, tdg, sx
                getattr(qc, op.gate)(t[0])
    return qc
