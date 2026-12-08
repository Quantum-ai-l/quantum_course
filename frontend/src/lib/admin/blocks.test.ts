import { describe, expect, it } from "vitest";
import { LESSON_BLOCKS } from "../demo/admin";
import { LESSON_CONTENT } from "../demo/lessons";
import { buildLesson, inlineMarkup, slugify, tableRows, validate, type Block } from "./blocks";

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

  it("блок кода: достаточно варианта Python, вкладки идут в порядке python, qiskit, pennylane", () => {
    const code = (python: string, qiskit = "", pennylane = ""): Block => ({ id: "c", type: "code", python, qiskit, pennylane });
    expect(validate([code("print(1)")], new Set()).map((e) => e.code)).toEqual([]);
    expect(validate([code(" ")], new Set()).map((e) => e.code)).toEqual(["required"]);
    const html = buildLesson([code("a<b", "q", "p")]).html;
    expect(html).toContain('<pre data-lib="python">a&lt;b</pre>');
    expect(html.indexOf('data-lib="python"')).toBeLessThan(html.indexOf('data-lib="qiskit"'));
    expect(html.indexOf('data-lib="qiskit"')).toBeLessThan(html.indexOf('data-lib="pennylane"'));
  });

  describe("таблица", () => {
    const table = (text: string, caption = ""): Block => ({ id: "t", type: "table", text, caption });

    it("сборка с подписью и без", () => {
      const text = "Гейт | Матрица\n**X** | $\\sigma_x$\n";
      expect(buildLesson([table(text)]).html).toBe(
        '<div class="table-wrap"><table><thead><tr><th scope="col">Гейт</th><th scope="col">Матрица</th></tr></thead>' +
          '<tbody><tr><td><strong>X</strong></td><td><span class="math inline">\\sigma_x</span></td></tr></tbody></table></div>',
      );
      expect(buildLesson([table(text, "Таблица 1")]).html).toContain("<table><caption>Таблица 1</caption><thead>");
    });

    it("литерал | через \| и пустые строки", () => {
      expect(tableRows("a | b\n\n  c \\| d | e  \n")).toEqual([["a", "b"], ["c | d", "e"]]);
    });

    it("термин в ячейке попадает в список терминов", () => {
      const built = buildLesson([table("Термин | Смысл\n[[термин:qubit\\|кубит]] | единица информации")]);
      expect(built.html).toContain('<span class="term" data-term="qubit">кубит</span>');
      expect(built.terms).toEqual(["qubit"]);
      expect(validate([table("Термин | Смысл\n[[термин:nope\\|нет]] | x")], new Set(["qubit"])).map((e) => e.code)).toEqual(["unknownTerm"]);
    });

    it("| внутри [[термин:…]] не делит ячейку, \\| — литерал", () => {
      expect(tableRows("Термин | Смысл\n[[термин:qubit|кубит]] | a \\| b")).toEqual([["Термин", "Смысл"], ["[[термин:qubit|кубит]]", "a | b"]]);
      const built = buildLesson([table("Термин | Смысл\n[[термин:qubit|кубит]] | x")]);
      expect(built.html).toContain('<td><span class="term" data-term="qubit">кубит</span></td><td>x</td>');
      expect(validate([table("Термин | Смысл\n[[термин:nope|нет]] | x")], new Set(["qubit"])).map((e) => e.code)).toEqual(["unknownTerm"]);
    });

    it("ошибки формы", () => {
      const shape = (text: string) => validate([table(text)], new Set()).map((e) => `${e.code}:${e.detail ?? ""}`);
      expect(shape("")).toEqual(["required:"]);
      expect(shape("a | b")).toEqual(["tableShape:rows"]);
      expect(shape("a | b\nc | d | e")).toEqual(["tableShape:cells"]);
      expect(shape("a\nb")).toEqual(["tableShape:columns: 1"]);
      expect(shape(Array(2).fill("1|2|3|4|5|6|7|8|9").join("\n"))).toEqual(["tableShape:columns: 9"]);
      expect(shape("a | b\nc | d")).toEqual([]);
    });
  });
});
