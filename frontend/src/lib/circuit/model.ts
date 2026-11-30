import type { CircuitDef, CircuitOp } from "@/lib/demo";
import { GATE, MAX_GATES, MAX_QUBITS, type GateId } from "./gates";

/**
 * Модель конструктора: вентиль стоит в колонке `col`; порядок выполнения — по колонкам.
 * В формат сервера (ТЗ бэкенда, 6.1) переводится функцией toDefinition.
 */
export type EditorOp = {
  id: string;
  gate: GateId;
  col: number;
  targets: number[];
  controls: number[];
  params: number[];
};

export type Circuit = { numQubits: number; ops: EditorOp[] };

/** Ожидание выбора управляющих (или второго целевого) кубитов после установки вентиля. */
export type Pending = { id: string; role: "controls" | "targets"; index: number } | null;

export type EditorState = {
  title: string;
  circuit: Circuit;
  past: Circuit[];
  future: Circuit[];
  selected: string | null;
  pending: Pending;
};

let seq = 0;
const newId = () => `op${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Все кубиты, которые вентиль занимает в своей колонке (с промежутком между ними). */
export function span(op: EditorOp): [number, number] {
  const all = [...op.targets, ...op.controls];
  return [Math.min(...all), Math.max(...all)];
}

export function opAt(c: Circuit, qubit: number, col: number): EditorOp | undefined {
  return c.ops.find((op) => {
    if (op.col !== col) return false;
    const [a, b] = span(op);
    return qubit >= a && qubit <= b;
  });
}

export function columnsCount(c: Circuit): number {
  return c.ops.reduce((m, op) => Math.max(m, op.col + 1), 0);
}

/** Соседние свободные кубиты для управляющих по умолчанию: сначала выше, потом ниже. */
function defaultPartners(c: Circuit, target: number, col: number, count: number): number[] | null {
  const out: number[] = [];
  for (let d = 1; d < c.numQubits && out.length < count; d++) {
    for (const q of [target - d, target + d]) {
      if (q >= 0 && q < c.numQubits && out.length < count && !opAt(c, q, col)) out.push(q);
    }
  }
  return out.length === count ? out : null;
}

/** Проверка, что промежуток вентиля в колонке не пересекается с другими вентилями. */
function spanFree(c: Circuit, op: EditorOp): boolean {
  const [a, b] = span(op);
  return !c.ops.some((o) => {
    if (o.id === op.id || o.col !== op.col) return false;
    const [x, y] = span(o);
    return x <= b && a <= y;
  });
}

export type Action =
  | { type: "place"; gate: GateId; qubit: number; col: number; params?: number[] }
  | { type: "move"; id: string; qubit: number; col: number }
  | { type: "remove"; id: string }
  | { type: "select"; id: string | null }
  | { type: "pick"; qubit: number }
  | { type: "finishPending" }
  | { type: "cancelPending" }
  | { type: "setParam"; id: string; index: number; value: number }
  | { type: "setQubits"; n: number }
  | { type: "clear" }
  | { type: "load"; circuit: Circuit; title?: string }
  | { type: "rename"; title: string }
  | { type: "undo" }
  | { type: "redo" };

/** Новое состояние схемы с записью в историю отмены. */
function commit(s: EditorState, circuit: Circuit, extra: Partial<EditorState> = {}): EditorState {
  return { ...s, ...extra, circuit, past: [...s.past.slice(-99), s.circuit], future: [] };
}

export function reducer(s: EditorState, a: Action): EditorState {
  const c = s.circuit;
  switch (a.type) {
    case "place": {
      const info = GATE[a.gate];
      if (a.qubit < 0 || a.qubit >= c.numQubits || c.ops.length >= MAX_GATES) return s;
      const partners = defaultPartners(c, a.qubit, a.col, info.controls + info.targets - 1);
      if (!partners) return s; // не хватает кубитов для многокубитного вентиля
      const op: EditorOp = {
        id: newId(),
        gate: a.gate,
        col: a.col,
        targets: info.targets === 2 ? [a.qubit, partners[0]!] : [a.qubit],
        controls: info.targets === 2 ? [] : partners,
        params: a.params ?? Array.from({ length: info.params }, () => Math.PI / 2),
      };
      // Клетка занята — новый вентиль заменяет старый (как в IBM Quantum Composer)
      const [lo, hi] = span(op);
      const rest = c.ops.filter((o) => {
        if (o.col !== op.col) return true;
        const [x, y] = span(o);
        return y < lo || x > hi;
      });
      const next: Circuit = { ...c, ops: [...rest, op] };
      const needsPick = info.controls > 0 || info.targets > 1;
      return commit(s, next, {
        selected: op.id,
        pending: needsPick ? { id: op.id, role: info.targets > 1 ? "targets" : "controls", index: info.targets > 1 ? 1 : 0 } : null,
      });
    }
    case "move": {
      const op = c.ops.find((o) => o.id === a.id);
      if (!op || a.qubit < 0 || a.qubit >= c.numQubits) return s;
      const shift = a.qubit - op.targets[0]!;
      const moved: EditorOp = {
        ...op,
        col: a.col,
        targets: op.targets.map((q) => q + shift),
        controls: op.controls.map((q) => q + shift),
      };
      const [lo, hi] = span(moved);
      if (lo < 0 || hi >= c.numQubits) return s;
      const rest = c.ops.filter((o) => o.id !== op.id);
      if (!spanFree({ ...c, ops: rest }, moved)) return s;
      return commit(s, { ...c, ops: [...rest, moved] }, { selected: moved.id });
    }
    case "remove":
      return commit(s, { ...c, ops: c.ops.filter((o) => o.id !== a.id) }, { selected: null, pending: null });
    case "select":
      return { ...s, selected: a.id, pending: s.pending && s.pending.id === a.id ? s.pending : null };
    case "pick": {
      // Выбор управляющего (или второго целевого) кубита в колонке ожидающего вентиля
      if (!s.pending) return s;
      const op = c.ops.find((o) => o.id === s.pending!.id);
      if (!op || op.targets[0] === a.qubit) return s;
      const role = s.pending.role;
      const list = [...op[role]];
      if (role === "controls" && list.includes(a.qubit) && list.indexOf(a.qubit) !== s.pending.index) return s;
      list[s.pending.index] = a.qubit;
      const updated: EditorOp = { ...op, [role]: list };
      const rest = c.ops.filter((o) => o.id !== op.id);
      if (!spanFree({ ...c, ops: rest }, updated)) return s;
      const nextIndex = s.pending.index + 1;
      const done = role === "targets" || nextIndex >= GATE[op.gate].controls;
      return commit(s, { ...c, ops: [...rest, updated] }, {
        pending: done ? null : { ...s.pending, index: nextIndex },
      });
    }
    case "finishPending":
      return { ...s, pending: null };
    case "cancelPending":
      // Отмена установки: вентиль убирается, как будто его не ставили
      if (!s.pending) return s;
      return s.past.length
        ? { ...s, circuit: s.past[s.past.length - 1]!, past: s.past.slice(0, -1), pending: null, selected: null }
        : { ...s, pending: null };
    case "setParam": {
      const ops = c.ops.map((o) =>
        o.id === a.id ? { ...o, params: o.params.map((p, i) => (i === a.index ? a.value : p)) } : o,
      );
      return commit(s, { ...c, ops });
    }
    case "setQubits": {
      const n = Math.max(1, Math.min(MAX_QUBITS, a.n));
      const ops = c.ops.filter((o) => span(o)[1] < n);
      return commit(s, { numQubits: n, ops }, { selected: null, pending: null });
    }
    case "clear":
      return commit(s, { ...c, ops: [] }, { selected: null, pending: null });
    case "load":
      return commit(s, a.circuit, { title: a.title ?? s.title, selected: null, pending: null });
    case "rename":
      return { ...s, title: a.title };
    case "undo": {
      const prev = s.past[s.past.length - 1];
      if (!prev) return s;
      return { ...s, circuit: prev, past: s.past.slice(0, -1), future: [s.circuit, ...s.future], selected: null, pending: null };
    }
    case "redo": {
      const next = s.future[0];
      if (!next) return s;
      return { ...s, circuit: next, past: [...s.past, s.circuit], future: s.future.slice(1), selected: null, pending: null };
    }
  }
}

export function initialState(circuit: Circuit, title: string): EditorState {
  return { title, circuit, past: [], future: [], selected: null, pending: null };
}

/** Схема конструктора → формат сервера. Измерение кубита q пишется в классический бит q. */
export function toDefinition(c: Circuit): CircuitDef {
  const sorted = [...c.ops].sort((a, b) => a.col - b.col || span(a)[0] - span(b)[0]);
  const ops: CircuitOp[] = sorted.map((o) => {
    const op: CircuitOp = { gate: o.gate, targets: o.targets };
    if (o.controls.length) op.controls = o.controls;
    if (o.params.length) op.params = o.params.map((p) => Math.round(p * 1e6) / 1e6);
    if (o.gate === "measure") op.clbits = o.targets;
    return op;
  });
  const cols = new Map<number, number[]>();
  sorted.forEach((o, i) => cols.set(o.col, [...(cols.get(o.col) ?? []), i]));
  const maxCol = sorted.length ? sorted[sorted.length - 1]!.col : -1;
  const columns = Array.from({ length: maxCol + 1 }, (_, k) => cols.get(k) ?? []);
  return { version: 1, num_qubits: c.numQubits, num_clbits: c.numQubits, ops, layout: { columns } };
}

/** Формат сервера → схема конструктора (измерение нескольких кубитов раскладывается по одному). */
export function fromDefinition(def: CircuitDef): Circuit {
  const colOf = new Map<number, number>();
  def.layout.columns.forEach((idxs, col) => idxs.forEach((i) => colOf.set(i, col)));
  const ops: EditorOp[] = [];
  def.ops.forEach((op, i) => {
    const col = colOf.get(i) ?? i;
    const gate = op.gate as GateId;
    if (!(gate in GATE)) return;
    if (gate === "measure" && op.targets.length > 1) {
      op.targets.forEach((q) => ops.push({ id: newId(), gate, col, targets: [q], controls: [], params: [] }));
      return;
    }
    ops.push({ id: newId(), gate, col, targets: [...op.targets], controls: [...(op.controls ?? [])], params: [...(op.params ?? [])] });
  });
  return { numQubits: def.num_qubits, ops };
}

const P = Math.PI;
type T = [GateId, number, number[], number[]?, number[]?]; // вентиль, колонка, цели, управляющие, параметры
const build = (n: number, list: T[]): Circuit => ({
  numQubits: n,
  ops: list.map(([gate, col, targets, controls = [], params = []]) => ({ id: newId(), gate, col, targets, controls, params })),
});

/** Шаблоны конструктора (ТЗ фронтенда, 5.3). Телепортация — с отложенным измерением, без классического управления. */
export const TEMPLATES: Record<string, () => Circuit> = {
  bell: () => build(2, [["h", 0, [0]], ["cx", 1, [1], [0]], ["measure", 2, [0]], ["measure", 2, [1]]]),
  ghz: () =>
    build(3, [["h", 0, [0]], ["cx", 1, [1], [0]], ["cx", 2, [2], [1]], ["measure", 3, [0]], ["measure", 3, [1]], ["measure", 3, [2]]]),
  teleport: () =>
    build(3, [
      ["ry", 0, [0], [], [P / 3]],
      ["h", 0, [1]],
      ["cx", 1, [2], [1]],
      ["cx", 2, [1], [0]],
      ["h", 3, [0]],
      ["cx", 4, [2], [1]],
      ["cz", 5, [2], [0]],
      ["measure", 6, [2]],
    ]),
  grover: () =>
    build(2, [
      ["h", 0, [0]], ["h", 0, [1]],
      ["cz", 1, [1], [0]],
      ["h", 2, [0]], ["h", 2, [1]],
      ["x", 3, [0]], ["x", 3, [1]],
      ["cz", 4, [1], [0]],
      ["x", 5, [0]], ["x", 5, [1]],
      ["h", 6, [0]], ["h", 6, [1]],
      ["measure", 7, [0]], ["measure", 7, [1]],
    ]),
  deutsch: () =>
    build(2, [["x", 0, [1]], ["h", 1, [0]], ["h", 1, [1]], ["cx", 2, [1], [0]], ["h", 3, [0]], ["measure", 4, [0]]]),
};

export const EMPTY: () => Circuit = () => ({ numQubits: 3, ops: [] });
