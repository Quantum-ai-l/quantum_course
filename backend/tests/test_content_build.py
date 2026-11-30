"""Сборка занятия из блоков: тот же HTML, что ожидает фронтенд (контракт 7.2), и очистка."""

from app.content.build import BlockIn, build_lesson, inline_markup, slugify, validate_blocks


def test_lesson_1_from_seed_matches_frontend_contract() -> None:
    built = build_lesson(
        [
            BlockIn(
                "callout",
                callout_kind="goals",
                text="Узнать, зачем нужны квантовые компьютеры\nПознакомиться с устройствами SpinQ",
            ),
            BlockIn("heading", heading_level=2, anchor="intro", text="Введение"),
            BlockIn(
                "paragraph",
                text="Квантовый компьютер использует законы квантовой механики для "
                "обработки информации. Основной элемент — [[термин:qubit|кубит]].",
            ),
            BlockIn(
                "list",
                list_ordered=False,
                text="Теория — объяснения и формулы\n"
                "Симулятор — конструктор схем\nУстройство SpinQ — лабораторные работы",
            ),
        ]
    )
    expected = (
        '<div class="callout" data-kind="goals"><ul>'
        "<li>Узнать, зачем нужны квантовые компьютеры</li>"
        "<li>Познакомиться с устройствами SpinQ</li></ul></div>"
        '<h2 id="intro">Введение</h2>'
        "<p>Квантовый компьютер использует законы квантовой механики для обработки информации. "
        'Основной элемент — <span class="term" data-term="qubit">кубит</span>.</p>'
        "<ul><li>Теория — объяснения и формулы</li><li>Симулятор — конструктор схем</li>"
        "<li>Устройство SpinQ — лабораторные работы</li></ul>"
    )
    assert built.html.replace("\n", "") == expected
    assert built.toc == [{"id": "intro", "text": "Введение", "level": 2}]
    assert built.terms == ["qubit"]


def test_formula_code_circuit_blocks() -> None:
    built = build_lesson(
        [
            BlockIn("formula", tex=r"|\psi\rangle = \alpha|0\rangle"),
            BlockIn("code", code_qiskit='qc.h(0)\nprint("x < y")'),
            BlockIn("circuit", circuit_id="0194-abc"),
        ]
    )
    assert r'<div class="math display">|\psi\rangle = \alpha|0\rangle</div>' in built.html
    assert '<pre data-lib="qiskit">qc.h(0)\nprint("x &lt; y")</pre>' in built.html
    assert '<div class="circuit" data-circuit-id="0194-abc"></div>' in built.html


def test_markup_and_sanitizing() -> None:
    html, terms = inline_markup(
        "**ж** *к* `a<b` $x^2$ [сайт](https://qiskit.org) [[термин:qubit|кубит]]"
    )
    assert html == (
        '<strong>ж</strong> <em>к</em> <code>a&lt;b</code> <span class="math inline">x^2</span> '
        '<a href="https://qiskit.org">сайт</a> <span class="term" data-term="qubit">кубит</span>'
    )
    assert terms == ["qubit"]
    # опасное: тег из текста экранируется, javascript: в ссылку не превращается
    built = build_lesson(
        [BlockIn("paragraph", text="<script>alert(1)</script> [x](javascript:alert(1))")]
    )
    assert "<script" not in built.html and "<a" not in built.html


def test_validation_codes() -> None:
    errors = validate_blocks(
        [
            BlockIn("paragraph", text=""),
            BlockIn("paragraph", text="[[термин:nope|нет]]"),
            BlockIn("figure", image_url="x.png", alt=""),
            BlockIn("heading", heading_level=2, text="Теория"),
            BlockIn("heading", heading_level=2, text="Теория"),
        ],
        {"qubit"},
    )
    assert [(e.index, e.code) for e in errors] == [
        (0, "required"),
        (1, "unknownTerm"),
        (2, "altRequired"),
        (4, "duplicateAnchor"),
    ]
    assert slugify("Схема цепи!") == "схема-цепи"
