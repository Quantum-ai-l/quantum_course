import { MAX_ANGLE } from "./gates";

/**
 * Разбор угла: число или выражение с pi — `pi/2`, `3*pi/4`, `-pi`, `0.5`, `2pi` (ТЗ фронтенда, 5.3).
 * Только числа, pi, + − * / и скобки; ничего не вычисляется через eval.
 * Возвращает радианы или null, если выражение неверное или |угол| > 4π.
 */
export function parseAngle(input: string): number | null {
  const src = input.trim().toLowerCase().replace(/π/g, "pi").replace(/(\d)\s*pi/g, "$1*pi");
  if (!src) return null;
  let i = 0;

  const peek = () => src[i];
  const skip = () => {
    while (src[i] === " ") i++;
  };

  function expr(): number | null {
    let left = term();
    skip();
    while (left !== null && (peek() === "+" || peek() === "-")) {
      const op = src[i++];
      const right = term();
      if (right === null) return null;
      left = op === "+" ? left + right : left - right;
      skip();
    }
    return left;
  }

  function term(): number | null {
    let left = factor();
    skip();
    while (left !== null && (peek() === "*" || peek() === "/")) {
      const op = src[i++];
      const right = factor();
      if (right === null) return null;
      if (op === "/" && right === 0) return null;
      left = op === "*" ? left * right : left / right;
      skip();
    }
    return left;
  }

  function factor(): number | null {
    skip();
    if (peek() === "-") {
      i++;
      const v = factor();
      return v === null ? null : -v;
    }
    if (peek() === "+") {
      i++;
      return factor();
    }
    if (peek() === "(") {
      i++;
      const v = expr();
      skip();
      if (peek() !== ")") return null;
      i++;
      return v;
    }
    if (src.startsWith("pi", i)) {
      i += 2;
      return Math.PI;
    }
    const m = /^\d+(\.\d+)?|^\.\d+/.exec(src.slice(i));
    if (!m) return null;
    i += m[0].length;
    return Number(m[0]);
  }

  const value = expr();
  skip();
  if (value === null || i !== src.length || !Number.isFinite(value)) return null;
  if (Math.abs(value) > MAX_ANGLE + 1e-9) return null;
  return value;
}

/** Угол для подписи и кода: кратные π/12 пишутся через pi, остальное — числом. */
export function formatAngle(rad: number, pi = "π"): string {
  const ratio = rad / Math.PI;
  for (const den of [1, 2, 3, 4, 6, 8, 12]) {
    const num = Math.round(ratio * den);
    if (Math.abs(ratio * den - num) < 1e-9) {
      if (num === 0) return "0";
      const sign = num < 0 ? "-" : "";
      const n = Math.abs(num);
      const top = n === 1 ? pi : `${n}*${pi}`;
      return den === 1 ? `${sign}${top}` : `${sign}${top}/${den}`;
    }
  }
  return String(Math.round(rad * 1e6) / 1e6);
}
