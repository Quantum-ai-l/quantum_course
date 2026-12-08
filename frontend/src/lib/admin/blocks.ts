/**
 * Блоки занятия (таблица lesson_blocks) и сборка HTML по контракту ТЗ бэкенда, 7.2.
 * Сервер делает то же при сохранении (PUT /admin/lessons/{id}/blocks); здесь — для
 * мгновенного предпросмотра в редакторе и проверки до отправки.
 */

export type CalloutKind = "goals" | "analogy" | "note" | "try" | "remember";

export type Block =
  | { id: string; type: "heading"; level: 2 | 3; text: string; anchor: string }
  | { id: string; type: "paragraph"; text: string }
  | { id: string; type: "list"; ordered: boolean; text: string }
  | { id: string; type: "callout"; kind: CalloutKind; text: string }
  | { id: string; type: "formula"; tex: string }
  | { id: string; type: "code"; python: string; qiskit: string; pennylane: string }
  | { id: string; type: "figure"; src: string; alt: string; caption: string }
  | { id: string; type: "circuit"; circuitId: string }
  | { id: string; type: "table"; text: string; caption: string };

export type BlockType = Block["type"];
/** id файла по ссылке рисунка /api/v1/files/{id}; старые data:-ссылки из браузера — null. */
export const fileIdOf = (src: string): string | null => /\/api\/v1\/files\/([0-9a-f-]{36})$/i.exec(src)?.[1] ?? null;

export const BLOCK_TYPES: BlockType[] = ["heading", "paragraph", "list", "callout", "formula", "code", "figure", "circuit", "table"];
export const CALLOUT_KINDS: CalloutKind[] = ["goals", "analogy", "note", "try", "remember"];

let seq = 0;
export const blockId = () => `b${Date.now().toString(36)}${(seq++).toString(36)}`;

export function emptyBlock(type: BlockType): Block {
  const id = blockId();
  switch (type) {
    case "heading": return { id, type, level: 2, text: "", anchor: "" };
    case "paragraph": return { id, type, text: "" };
    case "list": return { id, type, ordered: false, text: "" };
    case "callout": return { id, type, kind: "note", text: "" };
    case "formula": return { id, type, tex: "" };
    case "code": return { id, type, python: "", qiskit: "", pennylane: "" };
    case "figure": return { id, type, src: "", alt: "", caption: "" };
    case "circuit": return { id, type, circuitId: "" };
    case "table": return { id, type, text: "", caption: "" };
  }
}

/** Экранирование текста; в атрибутах дополнительно кавычки */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const attr = (s: string) => esc(s).replace(/"/g, "&quot;");

/** Якорь заголовка из текста: латиница/кириллица → строчные слова через дефис. */
export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "section"
  );
}

/**
 * Разметка в тексте (ТЗ бэкенда, 7.1): **жирный**, *курсив*, `код`, $формула$, [текст](url),
 * [[термин:slug|текст]]. Возвращает HTML и найденные термины.
 */
export function inlineMarkup(text: string): { html: string; terms: string[] } {
  const terms: string[] = [];
  const tokens: string[] = [];
  // Сначала прячем код и формулы, чтобы внутри них не срабатывала остальная разметка
  let s = text.replace(/`([^`]+)`/g, (_, c: string) => {
    tokens.push(`<code>${esc(c)}</code>`);
    return `\u0000${tokens.length - 1}\u0000`;
  });
  s = s.replace(/\$([^$]+)\$/g, (_, m: string) => {
    tokens.push(`<span class="math inline">${esc(m)}</span>`);
    return `\u0000${tokens.length - 1}\u0000`;
  });
  s = esc(s)
    .replace(/\[\[термин:([a-z0-9-]+)\|([^\]]+)\]\]/g, (_, slug: string, label: string) => {
      terms.push(slug);
      return `<span class="term" data-term="${slug}">${label}</span>`;
    })
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i: string) => tokens[Number(i)]!);
  return { html: s, terms };
}

const lines = (t: string) => t.split("\n").map((l) => l.trim()).filter(Boolean);

/** Таблица: строки через \n, ячейки через | (литерал — \|), как table_rows на сервере. */
/** Делит строку по | без \ перед ним и вне [[…]]; \| остаётся в ячейке до снятия экранирования. */
function splitCells(line: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let inTerm = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === "\\" && line[i + 1] === "|") {
      cur += "\\|";
      i++;
    } else if (line.startsWith("[[", i)) {
      inTerm = true;
      cur += "[[";
      i++;
    } else if (inTerm && line.startsWith("]]", i)) {
      inTerm = false;
      cur += "]]";
      i++;
    } else if (ch === "|" && !inTerm) {
      cells.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur);
  return cells;
}
export const TABLE_MIN_COLS = 2;
export const TABLE_MAX_COLS = 8;
export const tableRows = (text: string): string[][] =>
  text
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => splitCells(l).map((c) => c.replace(/\\\|/g, "|").trim()));

/** Ошибка формы таблицы: "rows" | "cells" | "columns: N" (сервер присылает то же с текстом после двоеточия). */
export function tableShapeError(rows: string[][]): string | null {
  if (rows.length < 2) return "rows";
  const cols = new Set(rows.map((r) => r.length));
  if (cols.size > 1) return "cells";
  const n = rows[0]!.length;
  return n < TABLE_MIN_COLS || n > TABLE_MAX_COLS ? `columns: ${n}` : null;
}

export type BlockError = { id: string; code: "required" | "unknownTerm" | "altRequired" | "duplicateAnchor" | "tableShape"; detail?: string };

/** Проверка блоков, как на сервере: обязательные поля и известные термины (иначе 422 с номером блока). */
export function validate(blocks: Block[], knownTerms: Set<string>): BlockError[] {
  const errors: BlockError[] = [];
  const anchors = new Set<string>();
  for (const b of blocks) {
    const required = (v: string) => !v.trim() && errors.push({ id: b.id, code: "required" });
    switch (b.type) {
      case "heading": {
        required(b.text);
        const a = b.anchor || slugify(b.text);
        if (anchors.has(a)) errors.push({ id: b.id, code: "duplicateAnchor", detail: a });
        anchors.add(a);
        break;
      }
      case "paragraph":
      case "list":
      case "callout":
        required(b.text);
        break;
      case "formula":
        required(b.tex);
        break;
      case "code":
        if (!b.python.trim() && !b.qiskit.trim() && !b.pennylane.trim()) errors.push({ id: b.id, code: "required" });
        break;
      case "figure":
        required(fileIdOf(b.src) ?? "");
        if (!b.alt.trim()) errors.push({ id: b.id, code: "altRequired" });
        break;
      case "circuit":
        required(b.circuitId);
        break;
      case "table": {
        required(b.text);
        const shape = b.text.trim() ? tableShapeError(tableRows(b.text)) : null;
        if (shape) errors.push({ id: b.id, code: "tableShape", detail: shape });
        break;
      }
    }
    if ("text" in b) {
      // В таблице разметка живёт в ячейках (там \| уже превращён в |), а не в сыром тексте
      const src = b.type === "table" ? tableRows(b.text).flat() : [b.text];
      for (const slug of src.flatMap((x) => inlineMarkup(x).terms)) {
        if (!knownTerms.has(slug)) errors.push({ id: b.id, code: "unknownTerm", detail: slug });
      }
    }
    if (b.type === "table") {
      for (const slug of inlineMarkup(b.caption).terms) {
        if (!knownTerms.has(slug)) errors.push({ id: b.id, code: "unknownTerm", detail: slug });
      }
    }
  }
  return errors;
}

/** Блоки → HTML занятия, оглавление и список терминов (то, что сервер пишет в lesson_contents). */
export function buildLesson(blocks: Block[]) {
  const terms = new Set<string>();
  const toc: { id: string; text: string; level: 2 | 3 }[] = [];
  const md = (t: string) => {
    const r = inlineMarkup(t);
    r.terms.forEach((x) => terms.add(x));
    return r.html;
  };
  const html = blocks
    .map((b) => {
      switch (b.type) {
        case "heading": {
          const id = b.anchor || slugify(b.text);
          toc.push({ id, text: b.text, level: b.level });
          return `<h${b.level} id="${attr(id)}">${md(b.text)}</h${b.level}>`;
        }
        case "paragraph":
          return `<p>${md(b.text)}</p>`;
        case "list": {
          const tag = b.ordered ? "ol" : "ul";
          return `<${tag}>${lines(b.text).map((l) => `<li>${md(l)}</li>`).join("")}</${tag}>`;
        }
        case "callout": {
          const ls = lines(b.text);
          const tag = b.kind === "try" ? "ol" : "ul";
          const body = ls.length > 1 ? `<${tag}>${ls.map((l) => `<li>${md(l)}</li>`).join("")}</${tag}>` : `<p>${md(ls[0] ?? "")}</p>`;
          return `<div class="callout" data-kind="${b.kind}">${body}</div>`;
        }
        case "formula":
          return `<div class="math display">${esc(b.tex)}</div>`;
        case "code": {
          const panes = [
            b.python.trim() && `<pre data-lib="python">${esc(b.python)}</pre>`,
            b.qiskit.trim() && `<pre data-lib="qiskit">${esc(b.qiskit)}</pre>`,
            b.pennylane.trim() && `<pre data-lib="pennylane">${esc(b.pennylane)}</pre>`,
          ].filter(Boolean);
          return `<div class="code-tabs">${panes.join("")}</div>`;
        }
        case "figure":
          return `<figure><img src="${attr(b.src)}" alt="${attr(b.alt)}"><figcaption>${md(b.caption)}</figcaption></figure>`;
        case "circuit":
          return `<div class="circuit" data-circuit-id="${attr(b.circuitId)}"></div>`;
        case "table": {
          const [head = [], ...body] = tableRows(b.text);
          const cap = b.caption.trim() ? `<caption>${md(b.caption)}</caption>` : "";
          const th = head.map((c) => `<th scope="col">${md(c)}</th>`).join("");
          const trs = body.map((r) => `<tr>${r.map((c) => `<td>${md(c)}</td>`).join("")}</tr>`).join("");
          return `<div class="table-wrap"><table>${cap}<thead><tr>${th}</tr></thead><tbody>${trs}</tbody></table></div>`;
        }
      }
    })
    .join("\n");
  return { html, toc, terms: [...terms] };
}
