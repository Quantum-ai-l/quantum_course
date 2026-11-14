import { readFileSync } from "node:fs";
import path from "node:path";

/** Частые пароли (по одному в строке); сравнение без учёта регистра. */
const COMMON = new Set(
  readFileSync(path.join(process.cwd(), "src/server/common-passwords.txt"), "utf-8")
    .split(/\r?\n/)
    .map((line) => line.trim().toLowerCase())
    .filter(Boolean),
);

export function isCommonPassword(password: string): boolean {
  return COMMON.has(password.trim().toLowerCase());
}
