/**
 * Сравнение распределений симулятора и устройства (ТЗ, этап 3): классическая верность
 * F = (Σ √(pᵢ·qᵢ))² и расстояние полной вариации TVD = ½ Σ |pᵢ − qᵢ|.
 */
export type Dist = Record<string, number>;

/** Отсчёты → доли (сумма 1). */
export function normalize(counts: Dist): Dist {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  if (total <= 0) return {};
  return Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, v / total]));
}

const keysOf = (p: Dist, q: Dist) => [...new Set([...Object.keys(p), ...Object.keys(q)])].sort();

export function fidelity(p: Dist, q: Dist): number {
  const s = keysOf(p, q).reduce((acc, k) => acc + Math.sqrt((p[k] ?? 0) * (q[k] ?? 0)), 0);
  return s * s;
}

export function tvd(p: Dist, q: Dist): number {
  return keysOf(p, q).reduce((acc, k) => acc + Math.abs((p[k] ?? 0) - (q[k] ?? 0)), 0) / 2;
}

/** Строки таблицы сравнения: исход, доля на симуляторе, на устройстве, разница. */
export function compareRows(p: Dist, q: Dist) {
  return keysOf(p, q).map((k) => ({ outcome: k, sim: p[k] ?? 0, device: q[k] ?? 0, diff: (q[k] ?? 0) - (p[k] ?? 0) }));
}

/**
 * Разбор файла результатов устройства: JSON {"00": 479, …} или CSV «исход,число» по строкам.
 * Формат экспорта SpinQ ещё не известен (открытый вопрос в задачах) — принимаются оба простых вида.
 */
export function parseCounts(text: string, numBits: number): Dist | null {
  const valid = (k: string, v: number) => new RegExp(`^[01]{${numBits}}$`).test(k) && Number.isInteger(v) && v >= 0;
  const out: Dist = {};
  try {
    const json = JSON.parse(text) as unknown;
    if (json && typeof json === "object" && !Array.isArray(json)) {
      for (const [k, v] of Object.entries(json as Record<string, unknown>)) {
        if (typeof v !== "number" || !valid(k, v)) return null;
        out[k] = v;
      }
      return Object.keys(out).length ? out : null;
    }
  } catch {
    // не JSON — пробуем CSV
  }
  for (const line of text.split(/\r?\n/)) {
    const row = line.trim();
    if (!row || /^[a-zа-я]/i.test(row)) continue; // пустые строки и заголовок
    const [k, v] = row.split(/[,;\t]/).map((x) => x.trim());
    const n = Number(v);
    if (!k || !valid(k, n)) return null;
    out[k] = (out[k] ?? 0) + n;
  }
  return Object.keys(out).length ? out : null;
}
