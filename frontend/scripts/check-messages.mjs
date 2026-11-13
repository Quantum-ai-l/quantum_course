// CI-проверка: во всех трёх файлах переводов одинаковый набор ключей.
import { readFileSync } from "node:fs";

const locales = ["kk", "ru", "en"];

function keys(obj, prefix = "") {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === "object" && v !== null ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

const sets = Object.fromEntries(
  locales.map((l) => [l, new Set(keys(JSON.parse(readFileSync(`messages/${l}.json`, "utf8"))))]),
);
const all = new Set(Object.values(sets).flatMap((s) => [...s]));
let bad = 0;
for (const l of locales) {
  for (const k of all) {
    if (!sets[l].has(k)) {
      console.error(`messages/${l}.json: нет ключа ${k}`);
      bad++;
    }
  }
}
if (bad) process.exit(1);
console.log(`OK: ${all.size} ключей во всех языках`);
