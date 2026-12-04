import { describe, expect, it } from "vitest";
import { LESSON_BLOCKS } from "../demo/admin";
import { LESSON_CONTENT } from "../demo/lessons";
import { buildLesson, inlineMarkup, slugify, validate } from "./blocks";

/** Сравнение без учёта переводов строк между блоками */
const flat = (s: string) => s.replace(/\n/g, "").trim();

describe("сборка HTML занятия из блоков", () => {
  it("занятия 1 и 2 из сида дают тот же HTML, что демо-содержимое", () => {
    for (const n of [1, 2]) {
      const built = buildLesson(LESSON_BLOCKS[n]!);
      expect(flat(built.html)).toBe(flat(LESSON_CONTENT[n]!.html));
      expect(built.toc).toEqual(LESSON_CONTENT[n]!.toc);
      expect(new Set(built.terms)).toEqual(new Set(LESSON_CONTENT[n]!.terms));
    }
  });

  it("разметка в тексте", () => {
    expect(inlineMarkup("**ж** и *к*, `a<b`, $x^2$, [сайт](https://qiskit.org)").html).toBe(
      '<strong>ж</strong> и <em>к</em>, <code>a&lt;b</code>, <span class="math inline">x^2</span>, <a href="https://qiskit.org">сайт</a>',
    );
    expect(inlineMarkup("<script>").html).toBe("&lt;script&gt;");
    expect(inlineMarkup("javascript ссылка [x](javascript:alert(1))").html).not.toContain("<a");
  });

  it("проверка: пустые поля, неизвестный термин, alt у рисунка, повтор якоря", () => {
    const errors = validate(
      [
        { id: "1", type: "paragraph", text: "" },
        { id: "2", type: "paragraph", text: "[[термин:nope|нет]]" },
        { id: "3", type: "figure", src: "/api/v1/files/01a1d9b2-be39-7e17-825a-f71b1edce687", alt: "", caption: "" },
        // рисунок не загружен в хранилище (старый data:-адрес из браузера) — нужен заново
        { id: "6", type: "figure", src: "data:image/png;base64,AAAA", alt: "Схема", caption: "" },
        { id: "4", type: "heading", level: 2, text: "Теория", anchor: "" },
        { id: "5", type: "heading", level: 2, text: "Теория", anchor: "" },
      ],
      new Set(["qubit"]),
    );
    expect(errors.map((e) => `${e.id}:${e.code}`)).toEqual(["1:required", "2:unknownTerm", "3:altRequired", "6:required", "5:duplicateAnchor"]);
    expect(slugify("Схема цепи!")).toBe("схема-цепи");
  });
});
