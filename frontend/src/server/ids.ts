import { randomBytes } from "node:crypto";

/**
 * UUID версии 7 (RFC 9562): 48 бит времени в мс + случайные биты.
 * Такие же id генерирует бэкенд (app/db/ids.py) — упорядочены по времени, удобны для индексов.
 */
export function uuidv7(): string {
  const bytes = randomBytes(16);
  const ms = BigInt(Date.now());
  for (let i = 0; i < 6; i++) bytes[i] = Number((ms >> BigInt(8 * (5 - i))) & 0xffn);
  bytes[6] = (bytes[6] & 0x0f) | 0x70; // версия 7
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // вариант RFC
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
