"""Сборка занятия из блоков (ТЗ бэкенда, 7.1–7.2).

Разметка в тексте: **жирный**, *курсив*, `код`, $формула$, [текст](https://…),
[[термин:slug|текст]]. Результат — HTML по контракту 7.2, оглавление и термины.
HTML очищается nh3 по разрешённому списку: никаких <script>, on*, javascript:.
Те же правила повторяет фронтенд (src/lib/admin/blocks.ts) для мгновенного предпросмотра.
"""

import re
from dataclasses import dataclass, field
from html import escape
from typing import Any, Literal

import nh3

CalloutKind = Literal["goals", "analogy", "note", "try", "remember"]
BlockKind = Literal[
    "heading", "paragraph", "list", "callout", "formula", "code", "figure", "circuit", "table"
]

ALLOWED_TAGS = {
    "h2",
    "h3",
    "p",
    "ul",
    "ol",
    "li",
    "strong",
    "em",
    "code",
    "a",
    "span",
    "div",
    "pre",
    "figure",
    "img",
    "figcaption",
    "table",
    "caption",
    "thead",
    "tbody",
    "tr",
    "th",
    "td",
}
ALLOWED_ATTRS = {
    "h2": {"id"},
    "h3": {"id"},
    "a": {"href"},
    "span": {"class", "data-term"},
    "div": {"class", "data-kind", "data-circuit-id"},
    "pre": {"data-lib"},
    "img": {"src", "alt"},
    "th": {"scope"},
}


@dataclass
class BlockIn:
    """Блок в том виде, в каком он лежит в lesson_blocks (поля по типу)."""

    type: BlockKind
    text: str | None = None
    heading_level: int | None = None
    anchor: str | None = None
    list_ordered: bool | None = None
    callout_kind: CalloutKind | None = None
    tex: str | None = None
    code_python: str | None = None
    code_qiskit: str | None = None
    code_pennylane: str | None = None
    image_url: str | None = None
    file_id: str | None = None
    alt: str | None = None
    caption: str | None = None
    circuit_id: str | None = None


@dataclass
class Built:
    html: str
    toc: list[dict[str, Any]] = field(default_factory=list)
    terms: list[str] = field(default_factory=list)
    text: str = ""  # для полнотекстового поиска


_TERM = re.compile(r"\[\[термин:([a-z0-9-]+)\|([^\]]+)\]\]")
_LINK = re.compile(r"\[([^\]]+)\]\((https?://[^\s)]+)\)")
_BOLD = re.compile(r"\*\*([^*]+)\*\*")
_ITALIC = re.compile(r"\*([^*]+)\*")
_CODE = re.compile(r"`([^`]+)`")
_MATH = re.compile(r"\$([^$]+)\$")
_SLOT = re.compile("\x00(\\d+)\x00")


def _esc(s: str) -> str:
    return escape(s, quote=False)


def _attr(s: str) -> str:
    return escape(s, quote=True)


def slugify(text: str) -> str:
    # как на фронтенде: всё, кроме букв и цифр, — дефис (подчёркивание тоже)
    s = re.sub(r"[\W_]+", "-", text.lower(), flags=re.UNICODE).strip("-")
    return s[:60] or "section"


def inline_markup(text: str) -> tuple[str, list[str]]:
    """Разметка в тексте → HTML и найденные термины."""
    terms: list[str] = []
    slots: list[str] = []

    def hide(html: str) -> str:
        slots.append(html)
        return f"\x00{len(slots) - 1}\x00"

    # код и формулы прячутся первыми, чтобы внутри них не срабатывала остальная разметка
    s = _CODE.sub(lambda m: hide(f"<code>{_esc(m[1])}</code>"), text)
    s = _MATH.sub(lambda m: hide(f'<span class="math inline">{_esc(m[1])}</span>'), s)
    s = _esc(s)

    def term(m: re.Match[str]) -> str:
        terms.append(m[1])
        return f'<span class="term" data-term="{m[1]}">{m[2]}</span>'

    s = _TERM.sub(term, s)
    s = _LINK.sub(r'<a href="\2">\1</a>', s)
    s = _BOLD.sub(r"<strong>\1</strong>", s)
    s = _ITALIC.sub(r"<em>\1</em>", s)
    s = _SLOT.sub(lambda m: slots[int(m[1])], s)
    return s, terms


def _lines(text: str | None) -> list[str]:
    return [ln.strip() for ln in (text or "").split("\n") if ln.strip()]


# | делит ячейки, если перед ним нет \ и он не внутри [[термин:slug|текст]]
TABLE_MIN_COLS, TABLE_MAX_COLS = 2, 8


def _split_cells(line: str) -> list[str]:
    """Делит строку по |, кроме \\| и | внутри [[…]]. Тот же проход — splitCells
    во фронтенде (src/lib/admin/blocks.ts), предпросмотр должен совпадать."""
    cells, cur, in_term, i = [], "", False, 0
    while i < len(line):
        two = line[i : i + 2]
        if two == "\\|" or two == "[[" or (two == "]]" and in_term):
            if two != "\\|":
                in_term = two == "[["
            cur += two
            i += 2
        elif line[i] == "|" and not in_term:
            cells.append(cur)
            cur, i = "", i + 1
        else:
            cur += line[i]
            i += 1
    cells.append(cur)
    return cells


def table_rows(text: str | None) -> list[list[str]]:
    """Текст блока-таблицы → строки и ячейки. Пустые строки пропускаются,
    ячейки режутся по | (литерал — \\|) и обрезаются по пробелам."""
    return [
        [c.replace("\\|", "|").strip() for c in _split_cells(ln)]
        for ln in (text or "").split("\n")
        if ln.strip()
    ]


def build_lesson(blocks: list[BlockIn]) -> Built:
    out: list[str] = []
    toc: list[dict[str, Any]] = []
    terms: list[str] = []
    plain: list[str] = []

    def md(text: str) -> str:
        html, found = inline_markup(text)
        terms.extend(t for t in found if t not in terms)
        plain.append(text)
        return html

    for b in blocks:
        if b.type == "heading":
            level = b.heading_level or 2
            anchor = b.anchor or slugify(b.text or "")
            toc.append({"id": anchor, "text": b.text or "", "level": level})
            out.append(f'<h{level} id="{_attr(anchor)}">{md(b.text or "")}</h{level}>')
        elif b.type == "paragraph":
            out.append(f"<p>{md(b.text or '')}</p>")
        elif b.type == "list":
            tag = "ol" if b.list_ordered else "ul"
            items = "".join(f"<li>{md(ln)}</li>" for ln in _lines(b.text))
            out.append(f"<{tag}>{items}</{tag}>")
        elif b.type == "callout":
            lines = _lines(b.text)
            tag = "ol" if b.callout_kind == "try" else "ul"
            if len(lines) > 1:
                body = f"<{tag}>{''.join(f'<li>{md(ln)}</li>' for ln in lines)}</{tag}>"
            else:
                body = f"<p>{md(lines[0] if lines else '')}</p>"
            out.append(f'<div class="callout" data-kind="{b.callout_kind or "note"}">{body}</div>')
        elif b.type == "formula":
            out.append(f'<div class="math display">{_esc(b.tex or "")}</div>')
        elif b.type == "code":
            panes = []
            if (b.code_python or "").strip():
                panes.append(f'<pre data-lib="python">{_esc(b.code_python or "")}</pre>')
            if (b.code_qiskit or "").strip():
                panes.append(f'<pre data-lib="qiskit">{_esc(b.code_qiskit or "")}</pre>')
            if (b.code_pennylane or "").strip():
                panes.append(f'<pre data-lib="pennylane">{_esc(b.code_pennylane or "")}</pre>')
            out.append(f'<div class="code-tabs">{"".join(panes)}</div>')
        elif b.type == "figure":
            cap = md(b.caption or "")
            out.append(
                f'<figure><img src="{_attr(b.image_url or "")}" alt="{_attr(b.alt or "")}">'
                f"<figcaption>{cap}</figcaption></figure>"
            )
        elif b.type == "table":
            grid = table_rows(b.text)
            head, data = grid[0] if grid else [], grid[1:]
            cap = f"<caption>{md(b.caption or '')}</caption>" if (b.caption or "").strip() else ""
            th = "".join(f'<th scope="col">{md(c)}</th>' for c in head)
            trs = "".join(f"<tr>{''.join(f'<td>{md(c)}</td>' for c in r)}</tr>" for r in data)
            out.append(
                f'<div class="table-wrap"><table>{cap}<thead><tr>{th}</tr></thead>'
                f"<tbody>{trs}</tbody></table></div>"
            )
        elif b.type == "circuit":
            out.append(f'<div class="circuit" data-circuit-id="{_attr(b.circuit_id or "")}"></div>')

    html = nh3.clean(
        "\n".join(out),
        tags=ALLOWED_TAGS,
        attributes=ALLOWED_ATTRS,
        url_schemes={"http", "https"},
        link_rel=None,
        strip_comments=True,
    )
    return Built(html=html, toc=toc, terms=terms, text=" ".join(plain))


# ---------- проверка блоков (ошибка 422 с номером блока) ----------


@dataclass
class BlockError:
    index: int
    code: Literal["required", "unknownTerm", "altRequired", "duplicateAnchor", "tableShape"]
    detail: str | None = None


def _table_shape_error(rows: list[list[str]]) -> str | None:
    """Сообщение об ошибке формы таблицы или None."""
    if len(rows) < 2:
        return "rows: нужна строка заголовков и хотя бы одна строка данных"
    cols = {len(r) for r in rows}
    if len(cols) > 1:
        return "cells: в каждой строке должно быть одинаковое число ячеек"
    n = cols.pop()
    if n < TABLE_MIN_COLS or n > TABLE_MAX_COLS:
        return f"columns: от {TABLE_MIN_COLS} до {TABLE_MAX_COLS} столбцов, сейчас {n}"
    return None


def validate_blocks(blocks: list[BlockIn], known_terms: set[str]) -> list[BlockError]:
    errors: list[BlockError] = []
    anchors: set[str] = set()
    for i, b in enumerate(blocks):

        def need(v: str | None, i: int = i) -> None:
            if not (v or "").strip():
                errors.append(BlockError(i, "required"))

        if b.type == "heading":
            need(b.text)
            anchor = b.anchor or slugify(b.text or "")
            if anchor in anchors:
                errors.append(BlockError(i, "duplicateAnchor", anchor))
            anchors.add(anchor)
        elif b.type in ("paragraph", "list", "callout"):
            need(b.text)
        elif b.type == "formula":
            need(b.tex)
        elif b.type == "code":
            if not any((c or "").strip() for c in (b.code_python, b.code_qiskit, b.code_pennylane)):
                errors.append(BlockError(i, "required"))
        elif b.type == "figure":
            need(b.image_url)
            if not (b.alt or "").strip():
                errors.append(BlockError(i, "altRequired"))
        elif b.type == "circuit":
            need(b.circuit_id)
        elif b.type == "table":
            need(b.text)
            shape = _table_shape_error(table_rows(b.text))
            if (b.text or "").strip() and shape:
                errors.append(BlockError(i, "tableShape", shape))
        # в таблице термины ищем по ячейкам, а не по сырому тексту
        texts = [c for r in table_rows(b.text) for c in r] if b.type == "table" else [b.text]
        for text in (*texts, b.caption):
            for slug in inline_markup(text or "")[1]:
                if slug not in known_terms:
                    errors.append(BlockError(i, "unknownTerm", slug))
    return errors
