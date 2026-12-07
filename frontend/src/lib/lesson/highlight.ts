import { createHighlighter, type Highlighter, type ThemeRegistration } from "shiki";

/**
 * Тема подсветки в цветах палитры (спецификация, раздел 5): ключевые слова — синий,
 * строки и числа — чернила, комментарии — приглушённый серый. Других цветов нет.
 */
const THEME: ThemeRegistration = {
  name: "qazquantum",
  type: "light",
  colors: { "editor.background": "#F5F7FA", "editor.foreground": "#1F2937" },
  tokenColors: [
    { scope: ["comment", "punctuation.definition.comment"], settings: { foreground: "#5B6474", fontStyle: "italic" } },
    { scope: ["keyword", "storage", "keyword.control", "keyword.operator.logical"], settings: { foreground: "#1D4ED8" } },
    { scope: ["string", "constant.numeric", "constant.language"], settings: { foreground: "#0B1B3F" } },
    { scope: ["entity.name.function", "support.function", "meta.function-call.generic"], settings: { foreground: "#0B1B3F", fontStyle: "bold" } },
    { scope: ["entity.name.function.decorator", "meta.function.decorator"], settings: { foreground: "#1D4ED8" } },
  ],
};

let highlighter: Promise<Highlighter> | null = null;

function getHighlighter() {
  highlighter ??= createHighlighter({ themes: [THEME], langs: ["python"] });
  return highlighter;
}

/** Код Python → HTML со строками `<span class="line">` (номера строк рисует CSS-счётчик). */
export async function highlightPython(code: string): Promise<string> {
  const h = await getHighlighter();
  return h.codeToHtml(code, { lang: "python", theme: "qazquantum" });
}
