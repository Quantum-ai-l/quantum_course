"""Модель шума «как на SpinQ Gemini Mini» (ТЗ бэкенда, 6.3 п. 5).

Значения ориентировочные, уточнить по эталонным запускам SpinQ (этап 3).
"""

from qiskit_aer.noise import NoiseModel, ReadoutError, depolarizing_error

# ориентировочно, уточнить по эталонным запускам SpinQ
P_DEPOL_1Q = 0.005  # деполяризация после однокубитного вентиля
P_DEPOL_2Q = 0.03  # деполяризация после двухкубитного вентиля
P_READOUT = 0.03  # вероятность ошибки считывания бита (симметричная)

# схема перед расчётом с шумом приводится к этому базису, чтобы шум вешался на понятные вентили
BASIS_GATES = ["u", "cx"]


def spinq_gemini_mini() -> NoiseModel:
    model = NoiseModel(basis_gates=BASIS_GATES)
    model.add_all_qubit_quantum_error(depolarizing_error(P_DEPOL_1Q, 1), ["u"])
    model.add_all_qubit_quantum_error(depolarizing_error(P_DEPOL_2Q, 2), ["cx"])
    model.add_all_qubit_readout_error(
        ReadoutError([[1 - P_READOUT, P_READOUT], [P_READOUT, 1 - P_READOUT]])
    )
    return model


def get_noise_model(name: str | None) -> NoiseModel | None:
    if name is None:
        return None
    if name == "spinq_gemini_mini":
        return spinq_gemini_mini()
    raise ValueError(f"unknown noise model: {name}")
