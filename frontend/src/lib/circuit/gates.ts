/**
 * Вентили конструктора — подмножество разрешённых сервером (ТЗ бэкенда, 6.1),
 * сгруппированное как в палитре (ТЗ фронтенда, 5.3).
 */
export type GateId =
  | "h" | "x" | "y" | "z" | "s" | "t" | "sdg" | "tdg" | "sx"
  | "rx" | "ry" | "rz" | "p"
  | "cx" | "cz" | "swap" | "ccx"
  | "measure";

export type GateGroup = "single" | "rotation" | "multi" | "measure";

export type GateInfo = {
  id: GateId;
  label: string;
  group: GateGroup;
  /** Сколько управляющих кубитов (cx — 1, ccx — 2) */
  controls: number;
  /** Сколько целевых кубитов (swap — 2) */
  targets: number;
  /** Число параметров-углов */
  params: number;
  /** Клавиша быстрой установки (ТЗ, 5.3) */
  key?: string;
};

export const GATES: GateInfo[] = [
  { id: "h", label: "H", group: "single", controls: 0, targets: 1, params: 0, key: "h" },
  { id: "x", label: "X", group: "single", controls: 0, targets: 1, params: 0, key: "x" },
  { id: "y", label: "Y", group: "single", controls: 0, targets: 1, params: 0, key: "y" },
  { id: "z", label: "Z", group: "single", controls: 0, targets: 1, params: 0, key: "z" },
  { id: "s", label: "S", group: "single", controls: 0, targets: 1, params: 0, key: "s" },
  { id: "t", label: "T", group: "single", controls: 0, targets: 1, params: 0, key: "t" },
  { id: "sdg", label: "S†", group: "single", controls: 0, targets: 1, params: 0 },
  { id: "tdg", label: "T†", group: "single", controls: 0, targets: 1, params: 0 },
  { id: "sx", label: "√X", group: "single", controls: 0, targets: 1, params: 0 },
  { id: "rx", label: "RX", group: "rotation", controls: 0, targets: 1, params: 1 },
  { id: "ry", label: "RY", group: "rotation", controls: 0, targets: 1, params: 1 },
  { id: "rz", label: "RZ", group: "rotation", controls: 0, targets: 1, params: 1 },
  { id: "p", label: "P", group: "rotation", controls: 0, targets: 1, params: 1 },
  { id: "cx", label: "CNOT", group: "multi", controls: 1, targets: 1, params: 0 },
  { id: "cz", label: "CZ", group: "multi", controls: 1, targets: 1, params: 0 },
  { id: "swap", label: "SWAP", group: "multi", controls: 0, targets: 2, params: 0 },
  { id: "ccx", label: "CCX", group: "multi", controls: 2, targets: 1, params: 0 },
  { id: "measure", label: "M", group: "measure", controls: 0, targets: 1, params: 0, key: "m" },
];

export const GATE = Object.fromEntries(GATES.map((g) => [g.id, g])) as Record<GateId, GateInfo>;
export const GROUPS: GateGroup[] = ["single", "rotation", "multi", "measure"];
export const MAX_QUBITS = 10;
export const MAX_GATES = 300;
export const MAX_ANGLE = 4 * Math.PI;
