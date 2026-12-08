import type { CircuitDef } from "@/lib/demo";

/**
 * Временный симулятор вектора состояния в браузере. По ТЗ (бэкенд, 6.3) схема считается на
 * сервере в Qiskit Aer через POST /simulations; пока эндпоинта нет, конструктор работает на этом.
 * Результат — в том же виде, что вернёт сервер. Порядок битов как в Qiskit: q0 — младший
 * (правый) символ строки исхода.
 */

export type SimResult = {
  shots: number;
  /** Исходы измеренных битов (строка c[n-1]…c[0]) → число попаданий; null — в схеме нет измерений */
  counts: Record<string, number> | null;
  /** Точные вероятности всех базисных состояний до измерения */
  probabilities: Record<string, number>;
  /** Амплитуды до измерения: [re, im] по базисным состояниям; null — состояние смешанное (после reset), сервер считает матрицей плотности */
  statevector: [number, number][] | null;
  /** Координаты на сфере Блоха для каждого кубита (через частичный след) */
  bloch: { x: number; y: number; z: number }[];
  /** Номера классических битов, которые измерялись */
  measured: number[];
};

export class SimError extends Error {
  constructor(public code: "MID_CIRCUIT_MEASUREMENT" | "UNSUPPORTED_GATE", public detail?: number) {
    super(code);
  }
}

type C = [number, number];
type M = [C, C, C, C]; // матрица 2×2: [a, b; c, d]

const S2 = Math.SQRT1_2;
const c = (re: number, im = 0): C => [re, im];
const expi = (t: number): C => [Math.cos(t), Math.sin(t)];

function matrix(gate: string, p: number[]): M | null {
  const t = p[0] ?? 0;
  switch (gate) {
    case "id": return [c(1), c(0), c(0), c(1)];
    case "h": return [c(S2), c(S2), c(S2), c(-S2)];
    case "x": return [c(0), c(1), c(1), c(0)];
    case "y": return [c(0), c(0, -1), c(0, 1), c(0)];
    case "z": return [c(1), c(0), c(0), c(-1)];
    case "s": return [c(1), c(0), c(0), c(0, 1)];
    case "sdg": return [c(1), c(0), c(0), c(0, -1)];
    case "t": return [c(1), c(0), c(0), expi(Math.PI / 4)];
    case "tdg": return [c(1), c(0), c(0), expi(-Math.PI / 4)];
    case "sx": return [c(0.5, 0.5), c(0.5, -0.5), c(0.5, -0.5), c(0.5, 0.5)];
    case "rx": return [c(Math.cos(t / 2)), c(0, -Math.sin(t / 2)), c(0, -Math.sin(t / 2)), c(Math.cos(t / 2))];
    case "ry": return [c(Math.cos(t / 2)), c(-Math.sin(t / 2)), c(Math.sin(t / 2)), c(Math.cos(t / 2))];
    case "rz": return [expi(-t / 2), c(0), c(0), expi(t / 2)];
    case "p": return [c(1), c(0), c(0), expi(t)];
    default: return null;
  }
}

const mul = (a: C, b: C): C => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const add = (a: C, b: C): C => [a[0] + b[0], a[1] + b[1]];

/** Применить 2×2 к целевому кубиту, если все управляющие равны 1. */
function apply(re: Float64Array, im: Float64Array, m: M, target: number, controls: number[]) {
  const tbit = 1 << target;
  const cmask = controls.reduce((acc, q) => acc | (1 << q), 0);
  for (let i = 0; i < re.length; i++) {
    if (i & tbit || (i & cmask) !== cmask) continue;
    const j = i | tbit;
    const a0: C = [re[i]!, im[i]!];
    const a1: C = [re[j]!, im[j]!];
    const n0 = add(mul(m[0], a0), mul(m[1], a1));
    const n1 = add(mul(m[2], a0), mul(m[3], a1));
    re[i] = n0[0]; im[i] = n0[1];
    re[j] = n1[0]; im[j] = n1[1];
  }
}

function swap(re: Float64Array, im: Float64Array, a: number, b: number, controls: number[] = []) {
  const cmask = controls.reduce((acc, q) => acc | (1 << q), 0);
  for (let i = 0; i < re.length; i++) {
    if ((i & cmask) !== cmask) continue;
    const ba = (i >> a) & 1;
    const bb = (i >> b) & 1;
    if (ba === 1 && bb === 0) {
      const j = (i & ~(1 << a)) | (1 << b);
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
}

const bits = (i: number, n: number) => i.toString(2).padStart(n, "0");

export function simulate(def: CircuitDef, shots = 1024): SimResult {
  const n = def.num_qubits;
  const re = new Float64Array(1 << n);
  const im = new Float64Array(1 << n);
  re[0] = 1;

  // Измерения допускаются только в конце (нет вентилей после измерения на том же кубите)
  const measuredAt = new Map<number, number>();
  const measured: number[] = [];
  def.ops.forEach((op, k) => {
    if (op.gate === "measure") {
      op.targets.forEach((q, j) => {
        measuredAt.set(q, k);
        measured.push(op.clbits?.[j] ?? q);
      });
      return;
    }
    const touched = [...op.targets, ...(op.controls ?? [])];
    if (touched.some((q) => measuredAt.has(q))) throw new SimError("MID_CIRCUIT_MEASUREMENT", k);
  });

  def.ops.forEach((op, k) => {
    const controls = op.controls ?? [];
    if (op.gate === "measure" || op.gate === "barrier") return;
    if (op.gate === "swap") return swap(re, im, op.targets[0]!, op.targets[1]!);
    if (op.gate === "cswap") return swap(re, im, op.targets[0]!, op.targets[1]!, controls);
    const base = { cx: "x", cy: "y", cz: "z", ch: "h", ccx: "x", crx: "rx", cry: "ry", crz: "rz", cp: "p" }[op.gate] ?? op.gate;
    const m = matrix(base, op.params ?? []);
    if (!m) throw new SimError("UNSUPPORTED_GATE", k);
    apply(re, im, m, op.targets[0]!, controls);
  });

  const probabilities: Record<string, number> = {};
  const statevector: [number, number][] = [];
  const probs: number[] = [];
  for (let i = 0; i < re.length; i++) {
    const p = re[i]! ** 2 + im[i]! ** 2;
    probs.push(p);
    statevector.push([re[i]!, im[i]!]);
    if (p > 1e-12) probabilities[bits(i, n)] = p;
  }

  // Сфера Блоха: ρ01 = Σ a(…0…)·conj(a(…1…)), x = 2 Re ρ01, y = −2 Im ρ01, z = ρ00 − ρ11
  const bloch = Array.from({ length: n }, (_, q) => {
    const bit = 1 << q;
    let r00 = 0, r11 = 0, rr = 0, ri = 0;
    for (let i = 0; i < re.length; i++) {
      if (i & bit) {
        r11 += probs[i]!;
        continue;
      }
      r00 += probs[i]!;
      const j = i | bit;
      // a_i · conj(a_j)
      rr += re[i]! * re[j]! + im[i]! * im[j]!;
      ri += im[i]! * re[j]! - re[i]! * im[j]!;
    }
    return { x: 2 * rr, y: -2 * ri, z: r00 - r11 };
  });

  let counts: Record<string, number> | null = null;
  if (measured.length) {
    // Классические биты — в порядке c[n-1]…c[0]; неизмеренные кубиты не попадают в исход
    const order = [...new Set(measured)].sort((a, b) => b - a);
    const qubitOfClbit = new Map<number, number>();
    def.ops.forEach((op) => {
      if (op.gate === "measure") op.targets.forEach((q, j) => qubitOfClbit.set(op.clbits?.[j] ?? q, q));
    });
    const cdf: number[] = [];
    probs.reduce((acc, p, i) => (cdf[i] = acc + p), 0);
    counts = {};
    for (let s = 0; s < shots; s++) {
      const r = Math.random() * cdf[cdf.length - 1]!;
      let lo = 0, hi = cdf.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cdf[mid]! < r) lo = mid + 1;
        else hi = mid;
      }
      const key = order.map((cb) => ((lo >> qubitOfClbit.get(cb)!) & 1).toString()).join("");
      counts[key] = (counts[key] ?? 0) + 1;
    }
  }

  return { shots, counts, probabilities, statevector, bloch, measured: [...new Set(measured)].sort((a, b) => a - b) };
}
