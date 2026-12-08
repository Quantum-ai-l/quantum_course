import { describe, expect, it } from "vitest";
import { saveStatus, snapshotOf } from "./saving";
import { toDefinition, TEMPLATES } from "./model";

describe("состояние сохранения", () => {
  const def = toDefinition(TEMPLATES.bell!());
  const snap = snapshotOf("Белл", def);

  it("идёт запрос — «Сохраняем…», даже если есть правки", () => {
    expect(saveStatus(snap, snap, true, true)).toBe("saving");
    expect(saveStatus(snap + "x", snap, true, true)).toBe("saving");
  });
  it("правки после сохранения — «Есть несохранённые изменения»", () => {
    expect(saveStatus(snapshotOf("Другое", def), snap, true, false)).toBe("dirty");
    expect(saveStatus(snapshotOf("Белл", toDefinition(TEMPLATES.ghz!())), snap, true, false)).toBe("dirty");
  });
  it("без правок: сохранённая схема — «Сохранено», новая — ничего", () => {
    expect(saveStatus(snap, snap, true, false)).toBe("saved");
    expect(saveStatus(snap, snap, false, false)).toBe("clean");
    expect(saveStatus(snap, null, false, false)).toBe("dirty");
  });
  it("пробелы вокруг названия правкой не считаются", () => {
    expect(snapshotOf("  Белл ", def)).toBe(snap);
  });
});
