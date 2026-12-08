"""Импорт OpenQASM 2/3 в формат схемы платформы (ТЗ бэкенда, 6.4 п. 7): обратное к build_circuit."""

import re
from typing import Any

from qiskit import QuantumCircuit, qasm2

from app.core.config import get_settings
from app.quantum.schema import GATES, CircuitDefinition, SimError, validate_definition

# палитра конструктора (frontend/src/lib/circuit/gates.ts): остальное он не покажет
PALETTE = frozenset("h x y z s t sdg tdg sx rx ry rz p cx cz swap ccx measure".split())
# имена из qelib1.inc, которые в схеме платформы называются иначе
ALIASES = {"u1": "p"}
_VERSION = re.compile(r"^\s*OPENQASM\s+(\d+)", re.MULTILINE)
_LINE = re.compile(r":(\d+):(\d+)")


class QasmParseError(SimError):
    """Ошибка разбора текста; line — номер строки, если парсер его назвал."""

    def __init__(self, message: str, line: int | None = None) -> None:
        super().__init__("QASM_PARSE_ERROR", message)
        self.line = line


def _parse(text: str) -> QuantumCircuit:
    match = _VERSION.search(re.sub(r"//[^\n]*", "", text))
    version = int(match.group(1)) if match else 2
    try:
        if version >= 3:
            from qiskit_qasm3_import import parse

            return parse(text)
        return qasm2.loads(text)
    except Exception as exc:  # у разных парсеров разные классы ошибок
        message = str(exc).strip()
        found = _LINE.search(message)
        raise QasmParseError(
            f"Cannot parse OpenQASM: {message[:300]}", int(found.group(1)) if found else None
        ) from exc


def _layout(ops: list[dict[str, Any]], n: int) -> dict[str, Any]:
    """Раскладка по колонкам: вентиль правее всего, что стоит на его кубитах и между ними."""
    free = [0] * n
    columns: list[list[int]] = []
    for i, op in enumerate(ops):
        qs = [*op["controls"], *op["targets"]]
        lo, hi = min(qs), max(qs)
        col = max(free[lo : hi + 1])
        for q in range(lo, hi + 1):
            free[q] = col + 1
        while len(columns) <= col:
            columns.append([])
        columns[col].append(i)
    return {"columns": columns}


def qasm_to_definition(text: str) -> CircuitDefinition:
    """Бросает SimError: QASM_PARSE_ERROR, UNSUPPORTED_GATE, QUBITS_LIMIT и ошибки схемы."""
    settings = get_settings()
    qc = _parse(text)
    if qc.num_qubits > settings.sim_max_qubits:
        raise SimError("QUBITS_LIMIT", f"num_qubits must be 1..{settings.sim_max_qubits}")
    ops: list[dict[str, Any]] = []
    for inst in qc.data:
        name = ALIASES.get(inst.operation.name, inst.operation.name)
        if name == "barrier":
            continue  # на расчёт не влияет
        if name not in PALETTE:
            raise SimError("UNSUPPORTED_GATE", f"Gate '{inst.operation.name}' is not supported")
        qubits = [qc.find_bit(q).index for q in inst.qubits]
        if name == "measure":
            ops.append(
                {
                    "gate": "measure",
                    "targets": qubits,
                    "controls": [],
                    "params": [],
                    "clbits": [qc.find_bit(c).index for c in inst.clbits],
                }
            )
            continue
        n_ctrl = GATES[name][0] or 0
        try:
            params = [float(p) for p in inst.operation.params]
        except TypeError as exc:  # неподставленный параметр
            raise QasmParseError("Circuit has unbound parameters") from exc
        ops.append(
            {
                "gate": name,
                "controls": qubits[:n_ctrl],
                "targets": qubits[n_ctrl:],
                "params": params,
            }
        )
    for op in ops:
        op.setdefault("clbits", None)
    raw = {
        "version": 1,
        "num_qubits": qc.num_qubits,
        "num_clbits": qc.num_clbits,
        "ops": ops,
    }
    defn = validate_definition(raw)
    defn.layout = _layout(ops, defn.num_qubits)
    return defn
