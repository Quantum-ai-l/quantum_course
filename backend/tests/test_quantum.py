"""Модуль app/quantum: проверка схемы, сборка, расчёт (ТЗ бэкенда, 6.1–6.3)."""

import math
from typing import Any

import pytest

from app.quantum.build import build_circuit
from app.quantum.schema import SimError, validate_definition
from app.quantum.simulate import run


def circ(n: int, ops: list[dict[str, Any]], clbits: int | None = None) -> dict[str, Any]:
    return {
        "version": 1,
        "num_qubits": n,
        "num_clbits": n if clbits is None else clbits,
        "ops": ops,
    }


BELL = [
    {"gate": "h", "targets": [0]},
    {"gate": "cx", "controls": [0], "targets": [1]},
    {"gate": "measure", "targets": [0, 1], "clbits": [0, 1]},
]


def code(definition: dict[str, Any], noise: str | None = None) -> str:
    with pytest.raises(SimError) as e:
        validate_definition(definition, noise)
    return e.value.code


def test_bell_ideal() -> None:
    r = run(circ(2, BELL), 2000)
    assert r["probabilities"] == pytest.approx({"00": 0.5, "11": 0.5})
    assert set(r["counts"]) <= {"00", "11"} and sum(r["counts"].values()) == 2000
    assert r["measured"] == [0, 1]
    assert len(r["statevector"]) == 4 and r["statevector"][0][0] == pytest.approx(math.sqrt(0.5))
    # запутанные кубиты: вектор Блоха нулевой
    assert all(abs(b["x"]) + abs(b["y"]) + abs(b["z"]) < 1e-9 for b in r["bloch"])


def test_no_measure_counts_null_and_bloch() -> None:
    r = run(circ(1, [{"gate": "h", "targets": [0]}]))
    assert r["counts"] is None and r["measured"] == []
    b = r["bloch"][0]
    assert (b["x"], b["y"], b["z"]) == pytest.approx((1, 0, 0), abs=1e-9)


def test_bit_order_like_qiskit() -> None:
    ops = [{"gate": "x", "targets": [0]}, {"gate": "measure", "targets": [0, 1], "clbits": [0, 1]}]
    r = run(circ(2, ops), 100)
    assert r["counts"] == {"01": 100}
    assert r["probabilities"] == {"01": pytest.approx(1.0)}


def test_counts_only_measured_bits() -> None:
    ops = [{"gate": "x", "targets": [1]}, {"gate": "measure", "targets": [1], "clbits": [1]}]
    r = run(circ(2, ops), 50)
    assert r["counts"] == {"1": 50} and r["measured"] == [1]


def test_bloch_y_and_z() -> None:
    r = run(circ(2, [{"gate": "sx", "targets": [0]}, {"gate": "x", "targets": [1]}]))
    assert r["bloch"][0]["y"] == pytest.approx(-1)  # SX|0> -> -Y
    assert r["bloch"][1]["z"] == pytest.approx(-1)


def test_noise_bell() -> None:
    r = run(circ(2, BELL), 8192, "spinq_gemini_mini")
    assert r["statevector"] is None
    assert r["probabilities"].get("01", 0) > 0 and r["probabilities"].get("10", 0) > 0
    assert r["counts"].get("01", 0) > 0 or r["counts"].get("10", 0) > 0
    assert sum(r["probabilities"].values()) == pytest.approx(1.0)
    assert len(r["bloch"]) == 2


def test_reset_uses_density_matrix() -> None:
    ops = [{"gate": "x", "targets": [0]}, {"gate": "reset", "targets": [0]}]
    r = run(circ(1, ops))
    assert r["statevector"] is None and r["probabilities"] == {"0": pytest.approx(1.0)}


def test_every_gate_builds() -> None:
    one = ["id", "x", "y", "z", "h", "s", "sdg", "t", "tdg", "sx"]
    ops: list[dict[str, Any]] = [{"gate": g, "targets": [0]} for g in one]
    ops += [{"gate": g, "targets": [1], "params": [0.7]} for g in ("rx", "ry", "rz", "p")]
    ops.append({"gate": "u", "targets": [2], "params": [0.1, 0.2, 0.3]})
    ops += [{"gate": g, "controls": [0], "targets": [1]} for g in ("cx", "cy", "cz", "ch")]
    ops += [
        {"gate": g, "controls": [0], "targets": [1], "params": [0.4]}
        for g in ("crx", "cry", "crz", "cp")
    ]
    ops += [
        {"gate": "swap", "targets": [0, 1]},
        {"gate": "ccx", "controls": [0, 1], "targets": [2]},
        {"gate": "cswap", "controls": [0], "targets": [1, 2]},
        {"gate": "reset", "targets": [2]},
        {"gate": "barrier", "targets": [0, 1, 2]},
        {"gate": "measure", "targets": [0, 1, 2], "clbits": [0, 1, 2]},
    ]
    defn = validate_definition(circ(3, ops))
    assert build_circuit(defn).size() >= len(ops) - 1
    r = run(circ(3, ops), 64)  # и все они считаются
    assert sum(r["counts"].values()) == 64


def test_matches_browser_formulas() -> None:
    # RY(pi/2)|0> = |+>, CRZ/CP не меняют вероятности базисных состояний
    r = run(circ(2, [{"gate": "ry", "targets": [0], "params": [math.pi / 2]}]))
    assert r["probabilities"] == pytest.approx({"00": 0.5, "01": 0.5})


@pytest.mark.parametrize(
    ("definition", "expected"),
    [
        (circ(11, []), "QUBITS_LIMIT"),
        (circ(0, []), "QUBITS_LIMIT"),
        (circ(1, [{"gate": "foo", "targets": [0]}]), "UNKNOWN_GATE"),
        (circ(2, [{"gate": "cx", "controls": [0], "targets": [0]}]), "CONTROL_EQUALS_TARGET"),
        (circ(1, [{"gate": "rx", "targets": [0], "params": [4 * math.pi + 0.1]}]), "ANGLE_LIMIT"),
        (circ(1, [{"gate": "rx", "targets": [0]}]), "BAD_PARAMS"),
        (circ(1, [{"gate": "h", "targets": [3]}]), "QUBIT_OUT_OF_RANGE"),
        (circ(1, [{"gate": "cx", "targets": [0]}]), "BAD_OPERANDS"),
        (circ(1, [{"gate": "h", "targets": [0]}] * 301), "GATES_LIMIT"),
        (
            circ(
                1,
                [{"gate": "measure", "targets": [0], "clbits": [0]}, {"gate": "x", "targets": [0]}],
            ),
            "MID_CIRCUIT_MEASUREMENT",
        ),
        (circ(1, [{"gate": "measure", "targets": [0], "clbits": [5]}]), "CLBIT_OUT_OF_RANGE"),
    ],
)
def test_validation_errors(definition: dict[str, Any], expected: str) -> None:
    assert code(definition) == expected


def test_noise_qubits_limit() -> None:
    assert code(circ(3, []), "spinq_gemini_mini") == "NOISE_QUBITS_LIMIT"


def test_barrier_after_measure_ok() -> None:
    ops = [{"gate": "measure", "targets": [0], "clbits": [0]}, {"gate": "barrier", "targets": [0]}]
    validate_definition(circ(1, ops))


def test_timeout(monkeypatch: pytest.MonkeyPatch) -> None:
    import time

    from app.core.config import get_settings
    from app.quantum import simulate

    monkeypatch.setattr(get_settings(), "sim_timeout_sec", 1)
    monkeypatch.setattr(simulate, "_run", lambda *a: time.sleep(3))
    with pytest.raises(SimError) as e:
        run(circ(1, []))
    assert e.value.code == "SIM_TIMEOUT"
