import katex from "katex";

/**
 * Формула TeX → HTML KaTeX с MathML для экранных чтецов (ТЗ фронтенда, 4.3, MathBlock).
 * Ошибка в формуле не ломает страницу: KaTeX покажет исходник красным.
 */
export function renderMath(tex: string, display: boolean): string {
  return katex.renderToString(tex, {
    displayMode: display,
    output: "htmlAndMathml",
    throwOnError: false,
    strict: "ignore",
  });
}
