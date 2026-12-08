"""Расчёт схемы на Qiskit Aer (ТЗ бэкенда, 6.3).

Результат — в том же виде, что у браузерного расчёта конструктора (simulate.ts во фронтенде):
shots, counts, probabilities, statevector, bloch, measured. Порядок битов как в Qiskit:
кубит 0 — младший (правый) символ строки исхода.
"""

import concurrent.futures
from typing import Any

import numpy as np
from qiskit import QuantumCircuit, transpile
from qiskit.quantum_info import DensityMatrix, partial_trace
from qiskit_aer import AerSimulator

from app.core.config import get_settings
from app.quantum.build import build_circuit
from app.quantum.noise import BASIS_GATES, get_noise_model
from app.quantum.schema import CircuitDefinition, SimError, validate_definition

_EPS = 1e-12


def _measured_clbits(defn: CircuitDefinition) -> list[int]:
    found: set[int] = set()
    for op in defn.ops:
        if op.gate == "measure":
            found.update(op.clbits if op.clbits is not None else op.targets)
    return sorted(found)


def _bloch_from_statevector(psi: np.ndarray[Any, Any], n: int) -> list[dict[str, float]]:
    """Сфера Блоха каждого кубита: частичный след по остальным кубитам."""
    tensor = psi.reshape((2,) * n)
    out = []
    for q in range(n):
        m = np.moveaxis(tensor, n - 1 - q, 0).reshape(2, -1)
        out.append(_bloch_from_rho(m @ m.conj().T))
    return out


def _bloch_from_rho(rho: np.ndarray[Any, Any]) -> dict[str, float]:
    return {
        "x": float(2 * rho[0, 1].real),
        "y": float(-2 * rho[0, 1].imag),
        "z": float(rho[0, 0].real - rho[1, 1].real),
    }


def _counts(
    defn: CircuitDefinition, shots: int, backend: AerSimulator, noisy: bool
) -> dict[str, int]:
    """Выборка по измеренным битам; в ключе только измеренные биты, c[n-1]…c[0]."""
    measured = _measured_clbits(defn)
    qc = build_circuit(defn, with_measure=True)
    qc = _transpile(qc, backend, noisy)
    result = backend.run(qc, shots=shots).result()
    nc = defn.num_clbits
    order = sorted(measured, reverse=True)
    counts: dict[str, int] = {}
    for key, value in result.get_counts().items():
        s = key.replace(" ", "")
        short = "".join(s[nc - 1 - k] for k in order)
        counts[short] = counts.get(short, 0) + int(value)
    return dict(sorted(counts.items()))


def _transpile(qc: QuantumCircuit, backend: AerSimulator, noisy: bool) -> QuantumCircuit:
    if noisy:
        return transpile(qc, basis_gates=BASIS_GATES, optimization_level=0)
    return transpile(qc, backend, optimization_level=0)


def _run(defn: CircuitDefinition, shots: int, noise: str | None) -> dict[str, Any]:
    n = defn.num_qubits
    has_reset = any(op.gate == "reset" for op in defn.ops)
    # reset недетерминирован в векторе состояния, поэтому такие схемы считаем матрицей плотности
    use_dm = noise is not None or has_reset
    noise_model = get_noise_model(noise)

    if use_dm:
        backend = AerSimulator(method="density_matrix", noise_model=noise_model)
        state = _transpile(build_circuit(defn, with_measure=False), backend, noise is not None)
        state.save_density_matrix()
        data = backend.run(state, shots=1).result().data(0)["density_matrix"]
        rho = np.asarray(DensityMatrix(data).data)
        probs = np.clip(np.real(np.diag(rho)), 0.0, None)
        bloch = [
            _bloch_from_rho(
                np.asarray(partial_trace(DensityMatrix(rho), [i for i in range(n) if i != q]).data)
            )
            for q in range(n)
        ]
        statevector = None
    else:
        backend = AerSimulator(method="statevector")
        state = _transpile(build_circuit(defn, with_measure=False), backend, False)
        state.save_statevector()
        psi = np.asarray(backend.run(state, shots=1).result().get_statevector().data)
        probs = np.abs(psi) ** 2
        bloch = _bloch_from_statevector(psi, n)
        statevector = [[float(a.real), float(a.imag)] for a in psi]

    measured = _measured_clbits(defn)
    counts = _counts(defn, shots, backend, noise is not None) if measured else None
    return {
        "shots": shots,
        "counts": counts,
        "probabilities": {format(i, f"0{n}b"): float(p) for i, p in enumerate(probs) if p > _EPS},
        "statevector": statevector,
        "bloch": bloch,
        "measured": measured,
    }


def run(
    definition: dict[str, Any] | CircuitDefinition, shots: int = 1024, noise: str | None = None
) -> dict[str, Any]:
    """Проверяет схему и считает её. Блокирующая; из async-кода вызывать через to_thread.

    Ошибки — SimError (в том числе SIM_TIMEOUT по SIM_TIMEOUT_SEC).
    """
    settings = get_settings()
    if not 1 <= shots <= settings.sim_max_shots:
        raise SimError("SHOTS_LIMIT", f"shots must be 1..{settings.sim_max_shots}")
    defn = validate_definition(definition, noise)
    pool = concurrent.futures.ThreadPoolExecutor(max_workers=1)
    future = pool.submit(_run, defn, shots, noise)
    try:
        return future.result(timeout=settings.sim_timeout_sec)
    except concurrent.futures.TimeoutError:
        raise SimError("SIM_TIMEOUT", "Simulation timed out") from None
    finally:
        # поток Aer нельзя прервать; жёсткий лимит ставит Celery (time_limit у задачи)
        pool.shutdown(wait=False)
