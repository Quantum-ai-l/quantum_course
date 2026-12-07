import { describe, expect, it } from "vitest";
import { formatAngle, parseAngle } from "./angle";
import { toPennyLane, toQasm3, toQiskit } from "./export";
import { fromDefinition, initialState, reducer, TEMPLATES, toDefinition } from "./model";
import { SimError, simulate } from "./simulate";

const close = (a: number, b: number, eps = 1e-9) => expect(Math.abs(a - b)).toBeLessThan(eps);

describe("parseAngle", () => {
  it("понимает числа и выражения с pi", () => {
    close(parseAngle("pi/2")!, Math.PI / 2);
    close(parseAngle("3*pi/4")!, (3 * Math.PI) / 4);
    close(parseAngle("-pi")!, -Math.PI);
    close(parseAngle("2pi")!, 2 * Math.PI);
    close(parseAngle("(pi + pi)/4")!, Math.PI / 2);
    close(parseAngle("0.5")!, 0.5);
    close(parseAngle("π/3")!, Math.PI / 3);
  });
  it("отклоняет неверное и слишком большое", () => {
    expect(parseAngle("")).toBeNull();
    expect(parseAngle("pi/")).toBeNull();
    expect(parseAngle("alert(1)")).toBeNull();
    expect(parseAngle("1/0")).toBeNull();
    expect(parseAngle("5*pi")).toBeNull();
  });
  it("formatAngle пишет кратные π дробью", () => {
    expect(formatAngle(Math.PI / 2, "pi")).toBe("pi/2");
    expect(formatAngle((3 * Math.PI) / 4, "pi")).toBe("3*pi/4");
    expect(formatAngle(-Math.PI, "pi")).toBe("-pi");
    expect(formatAngle(0.123)).toBe("0.123");
  });
});

describe("simulate", () => {
  it("Белл: только 00 и 11 по 1/2", () => {
    const r = simulate(toDefinition(TEMPLATES.bell!()), 2000);
    close(r.probabilities["00"]!, 0.5);
    close(r.probabilities["11"]!, 0.5);
    expect(Object.keys(r.counts!).sort()).toEqual(["00", "11"]);
    expect(Object.values(r.counts!).reduce((a, b) => a + b, 0)).toBe(2000);
    // запутанные кубиты: вектор Блоха в центре
    close(r.bloch[0]!.x, 0);
    close(r.bloch[0]!.z, 0);
  });
  it("Гровер на 2 кубитах находит 11 с вероятностью 1", () => {
    const r = simulate(toDefinition(TEMPLATES.grover!()));
    close(r.probabilities["11"]!, 1);
  });
  it("Дойч для сбалансированной функции даёт 1 на q0", () => {
    const r = simulate(toDefinition(TEMPLATES.deutsch!()));
    expect(Object.keys(r.counts!)).toEqual(["1"]);
  });
  it("порядок битов как в Qiskit: X на q0 → исход 01", () => {
    const def = { version: 1 as const, num_qubits: 2, num_clbits: 2, ops: [{ gate: "x", targets: [0] }], layout: { columns: [[0]] } };
    close(simulate(def).probabilities["01"]!, 1);
  });
  it("H и S: вектор Блоха смотрит вдоль +y", () => {
    const def = { version: 1 as const, num_qubits: 1, num_clbits: 1, ops: [{ gate: "h", targets: [0] }, { gate: "s", targets: [0] }], layout: { columns: [[0], [1]] } };
    const b = simulate(def).bloch[0]!;
    close(b.x, 0);
    close(b.y, 1);
    close(b.z, 0);
  });
  it("телепортация переносит RY(π/3)|0⟩ на q2", () => {
    // угол в формате сервера округлён до 6 знаков — отсюда допуск 1e-6
    const r = simulate(toDefinition(TEMPLATES.teleport!()));
    close(r.bloch[2]!.z, Math.cos(Math.PI / 3), 1e-6);
    close(r.bloch[2]!.x, Math.sin(Math.PI / 3), 1e-6);
  });
  it("вентиль после измерения — ошибка с номером операции", () => {
    const def = { version: 1 as const, num_qubits: 1, num_clbits: 1, ops: [{ gate: "measure", targets: [0], clbits: [0] }, { gate: "h", targets: [0] }], layout: { columns: [[0], [1]] } };
    expect(() => simulate(def)).toThrowError(SimError);
  });
});

describe("редактор", () => {
  it("ставит CNOT с управляющим по умолчанию и даёт выбрать другой", () => {
    let s = initialState({ numQubits: 3, ops: [] }, "t");
    s = reducer(s, { type: "place", gate: "cx", qubit: 2, col: 0 });
    expect(s.circuit.ops[0]!.controls).toEqual([1]);
    expect(s.pending?.role).toBe("controls");
    s = reducer(s, { type: "pick", qubit: 0 });
    expect(s.circuit.ops[0]!.controls).toEqual([0]);
    expect(s.pending).toBeNull();
  });
  it("отмена и повтор", () => {
    let s = initialState({ numQubits: 1, ops: [] }, "t");
    s = reducer(s, { type: "place", gate: "h", qubit: 0, col: 0 });
    s = reducer(s, { type: "place", gate: "x", qubit: 0, col: 1 });
    s = reducer(s, { type: "undo" });
    expect(s.circuit.ops.map((o) => o.gate)).toEqual(["h"]);
    s = reducer(s, { type: "redo" });
    expect(s.circuit.ops.map((o) => o.gate)).toEqual(["h", "x"]);
  });
  it("вентиль на занятую клетку заменяет старый", () => {
    let s = initialState({ numQubits: 1, ops: [] }, "t");
    s = reducer(s, { type: "place", gate: "h", qubit: 0, col: 0 });
    s = reducer(s, { type: "place", gate: "x", qubit: 0, col: 0 });
    expect(s.circuit.ops.map((o) => o.gate)).toEqual(["x"]);
  });
  it("уменьшение числа кубитов убирает вентили с удалённых линий", () => {
    let s = initialState(TEMPLATES.ghz!(), "t");
    s = reducer(s, { type: "setQubits", n: 2 });
    expect(s.circuit.ops.every((o) => [...o.targets, ...o.controls].every((q) => q < 2))).toBe(true);
  });
  it("toDefinition и fromDefinition сохраняют схему", () => {
    const def = toDefinition(TEMPLATES.ghz!());
    expect(toDefinition(fromDefinition(def))).toEqual(def);
  });
});

describe("экспорт", () => {
  const def = toDefinition(TEMPLATES.bell!());
  it("Qiskit", () => {
    const code = toQiskit(def);
    expect(code).toContain("qc = QuantumCircuit(2, 2)");
    expect(code).toContain("qc.h(0)");
    expect(code).toContain("qc.cx(0, 1)");
    expect(code).toContain("shots=1024");
  });
  it("PennyLane", () => {
    const code = toPennyLane(def);
    expect(code).toContain("qml.Hadamard(wires=0)");
    expect(code).toContain("qml.CNOT(wires=[0, 1])");
    expect(code).toContain("qml.counts(wires=[0, 1])");
  });
  it("OpenQASM 3 с углом через pi", () => {
    const rot = { version: 1 as const, num_qubits: 1, num_clbits: 1, ops: [{ gate: "ry", targets: [0], params: [Math.PI / 2] }], layout: { columns: [[0]] } };
    expect(toQasm3(rot)).toContain("ry(pi/2) q[0];");
    expect(toQasm3(def)).toContain("c[1] = measure q[1];");
  });
});

describe("сфера Блоха", () => {
  const one = (ops: { gate: string; targets: number[]; params?: number[] }[]) =>
    simulate({ version: 1, num_qubits: 1, num_clbits: 1, ops, layout: { columns: ops.map((_, i) => [i]) } }).bloch[0]!;
  const vec = (b: { x: number; y: number; z: number }, x: number, y: number, z: number) => {
    close(b.x, x);
    close(b.y, y);
    close(b.z, z);
  };
  it("|0⟩ → +z, |1⟩ → −z", () => {
    vec(one([]), 0, 0, 1);
    vec(one([{ gate: "x", targets: [0] }]), 0, 0, -1);
  });
  it("|+⟩ → +x, |−⟩ → −x, |+i⟩ → +y, |−i⟩ → −y (как в Qiskit)", () => {
    vec(one([{ gate: "h", targets: [0] }]), 1, 0, 0);
    vec(one([{ gate: "x", targets: [0] }, { gate: "h", targets: [0] }]), -1, 0, 0);
    vec(one([{ gate: "h", targets: [0] }, { gate: "s", targets: [0] }]), 0, 1, 0);
    vec(one([{ gate: "h", targets: [0] }, { gate: "sdg", targets: [0] }]), 0, -1, 0);
  });
  it("RX(π/2)|0⟩ → −y, RY(θ)|0⟩ → (sin θ, 0, cos θ)", () => {
    vec(one([{ gate: "rx", targets: [0], params: [Math.PI / 2] }]), 0, -1, 0);
    const th = 0.7;
    vec(one([{ gate: "ry", targets: [0], params: [th] }]), Math.sin(th), 0, Math.cos(th));
  });
  it("частично запутанный кубит: вектор короче единицы", () => {
    // RY(θ) на q0, затем CNOT: длина вектора q1 = |cos θ|
    const th = Math.PI / 3;
    const r = simulate({
      version: 1, num_qubits: 2, num_clbits: 2,
      ops: [{ gate: "ry", targets: [0], params: [th] }, { gate: "cx", controls: [0], targets: [1] }],
      layout: { columns: [[0], [1]] },
    });
    const b = r.bloch[1]!;
    close(Math.hypot(b.x, b.y, b.z), Math.abs(Math.cos(th)));
  });
});

describe("метрики лабораторной", async () => {
  const { fidelity, tvd, normalize, parseCounts } = await import("../lab/metrics");
  it("эталонный запуск Белла: F ≈ 0.936, TVD ≈ 0.063", () => {
    const sim = { "00": 0.5, "11": 0.5 };
    const dev = normalize({ "00": 479, "01": 35, "10": 30, "11": 480 });
    expect(fidelity(sim, dev)).toBeCloseTo(0.9365, 3);
    expect(tvd(sim, dev)).toBeCloseTo(65 / 1024, 6);
    expect(fidelity(sim, sim)).toBeCloseTo(1, 12);
  });
  it("разбор файла результатов: JSON и CSV", () => {
    expect(parseCounts('{"00": 10, "11": 12}', 2)).toEqual({ "00": 10, "11": 12 });
    expect(parseCounts("outcome,count\n00,10\n11;12\n", 2)).toEqual({ "00": 10, "11": 12 });
    expect(parseCounts('{"0": 10}', 2)).toBeNull();
    expect(parseCounts("00,-1", 2)).toBeNull();
  });
});
