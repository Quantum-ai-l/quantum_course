"""Формат схемы платформы и её проверка (ТЗ бэкенда, 6.1 и 6.2).

Структуру разбирает pydantic, а смысл (вентили, индексы, лимиты) проверяет `validate_definition`:
она отдаёт стабильные коды ошибок, по которым фронтенд показывает перевод.
"""

import math
from typing import Any

from pydantic import BaseModel, Field

from app.core.config import get_settings

NOISE_MODELS = ("spinq_gemini_mini",)
# устройство SpinQ Gemini Mini двухкубитное
NOISE_MAX_QUBITS = 2
MAX_ANGLE = 4 * math.pi


class Op(BaseModel):
    gate: str
    targets: list[int] = Field(default_factory=list)
    controls: list[int] = Field(default_factory=list)
    params: list[float] = Field(default_factory=list)
    clbits: list[int] | None = None


class CircuitDefinition(BaseModel):
    version: int = 1
    num_qubits: int
    num_clbits: int = 0
    ops: list[Op] = Field(default_factory=list)
    # только для отображения в конструкторе, на расчёт не влияет
    layout: dict[str, Any] | None = None


# вентиль -> (число управляющих, число целей, число параметров); None — любое число
GATES: dict[str, tuple[int | None, int | None, int]] = {
    **{g: (0, 1, 0) for g in ("id", "x", "y", "z", "h", "s", "sdg", "t", "tdg", "sx")},
    **{g: (0, 1, 1) for g in ("rx", "ry", "rz", "p")},
    "u": (0, 1, 3),
    **{g: (1, 1, 0) for g in ("cx", "cy", "cz", "ch")},
    "swap": (0, 2, 0),
    **{g: (1, 1, 1) for g in ("crx", "cry", "crz", "cp")},
    "ccx": (2, 1, 0),
    "cswap": (1, 2, 0),
    "measure": (0, None, 0),
    "reset": (0, None, 0),
    "barrier": (0, None, 0),
}


class SimError(Exception):
    """Ошибка проверки схемы или расчёта: код и сообщение, при ошибке в операции — её номер."""

    def __init__(self, code: str, message: str, op_index: int | None = None) -> None:
        super().__init__(code)
        self.code = code
        self.message = message
        self.op_index = op_index


def first_op_after_measure(defn: CircuitDefinition) -> int | None:
    """Номер первой операции, стоящей после измерения своего кубита; None — измерения в конце.

    Барьер после измерения допустим: на состояние он не влияет.
    """
    measured: set[int] = set()
    for k, op in enumerate(defn.ops):
        if op.gate == "measure":
            measured.update(op.targets)
        elif op.gate != "barrier" and measured.intersection([*op.targets, *op.controls]):
            return k
    return None


def validate_definition(
    raw: dict[str, Any] | CircuitDefinition, noise: str | None = None
) -> CircuitDefinition:
    """Разбирает и проверяет схему; при ошибке бросает SimError (в API — 422)."""
    settings = get_settings()
    if isinstance(raw, CircuitDefinition):
        defn = raw
    else:
        try:
            defn = CircuitDefinition.model_validate(raw)
        except ValueError as exc:
            raise SimError("INVALID_CIRCUIT", "Circuit has invalid structure") from exc
    n = defn.num_qubits
    if defn.version != 1:
        raise SimError("UNSUPPORTED_VERSION", "Unsupported circuit version")
    if n < 1 or n > settings.sim_max_qubits:
        raise SimError("QUBITS_LIMIT", f"num_qubits must be 1..{settings.sim_max_qubits}")
    if not 0 <= defn.num_clbits <= settings.sim_max_qubits:
        raise SimError("CLBITS_LIMIT", f"num_clbits must be 0..{settings.sim_max_qubits}")
    if len(defn.ops) > settings.sim_max_gates:
        raise SimError("GATES_LIMIT", f"At most {settings.sim_max_gates} operations")
    if noise is not None:
        if noise not in NOISE_MODELS:
            raise SimError("UNKNOWN_NOISE_MODEL", "Unknown noise model")
        if n > NOISE_MAX_QUBITS:
            raise SimError(
                "NOISE_QUBITS_LIMIT", f"Noise is available up to {NOISE_MAX_QUBITS} qubits"
            )

    for k, op in enumerate(defn.ops):
        spec = GATES.get(op.gate)
        if spec is None:
            raise SimError("UNKNOWN_GATE", f"Unknown gate '{op.gate}'", k)
        n_ctrl, n_tgt, n_par = spec
        if len(op.controls) != n_ctrl or (n_tgt is not None and len(op.targets) != n_tgt):
            raise SimError("BAD_OPERANDS", f"Wrong number of qubits for '{op.gate}'", k)
        if op.gate in ("measure", "reset") and not op.targets:
            raise SimError("BAD_OPERANDS", f"'{op.gate}' needs at least one target", k)
        if len(op.params) != n_par:
            raise SimError("BAD_PARAMS", f"'{op.gate}' takes {n_par} parameters", k)
        qubits = [*op.controls, *op.targets]
        if any(not 0 <= q < n for q in qubits):
            raise SimError("QUBIT_OUT_OF_RANGE", "Qubit index out of range", k)
        if len(set(qubits)) != len(qubits):
            code = "CONTROL_EQUALS_TARGET" if op.controls else "DUPLICATE_QUBIT"
            raise SimError(code, "Qubits of one operation must differ", k)
        if any(not math.isfinite(a) or abs(a) > MAX_ANGLE for a in op.params):
            raise SimError("ANGLE_LIMIT", "Angle must be within 4*pi", k)
        if op.gate == "measure":
            # без указанных clbits бит равен номеру кубита, как в конструкторе
            clbits = op.clbits if op.clbits is not None else list(op.targets)
            if len(clbits) != len(op.targets):
                raise SimError("BAD_CLBITS", "clbits must match targets", k)
            if any(not 0 <= c < defn.num_clbits for c in clbits):
                raise SimError("CLBIT_OUT_OF_RANGE", "Classical bit index out of range", k)
            op.clbits = list(clbits)
        elif op.clbits:
            raise SimError("BAD_CLBITS", "clbits only for measure", k)

    mid = first_op_after_measure(defn)
    if mid is not None:
        raise SimError("MID_CIRCUIT_MEASUREMENT", "Gates after measurement are not supported", mid)
    return defn
