"""БД 1.5: шаги занятия, как на Stepik

- step_kind, lesson_steps, lesson_step_translations — шаги занятия, общие для трёх языков;
- lesson_step_contents — собранный HTML шага теории (кеш);
- lesson_blocks.step_id — блок принадлежит шагу (составной FK не даёт взять шаг чужого занятия);
- quiz_questions.step_id — вопрос шага; quiz_id и position у него NULL;
- quizzes: тест занятия только контрольный (самопроверка перешла в шаги-вопросы);
- step_progress, step_answers — открытые и решённые шаги, ответы на шаги-вопросы;
- lesson_progress.last_step_id вместо last_anchor и reached_end;
- lesson_contents: остаётся только поиск (html и toc удаляются).

Перенос: блоки занятия делятся на шаги теории по заголовкам второго уровня (заголовок —
название шага, как блок удаляется; блоки до первого заголовка — шаг «Введение»). Шаги
размечаются по русскому набору блоков (только блок «Цели» до заголовка — шаг «Цели занятия»); язык с другим числом заголовков целиком кладётся
в первый шаг, такие занятия печатаются. Вопросы неконтрольного теста занятия становятся
шагами-вопросами в конце, тест удаляется вместе с попытками (демо-данные). Прогресс
переносится так, чтобы статус занятий не изменился.

Кеш lesson_step_contents миграция не собирает: его собирает сервер (при сохранении блоков
и при первом чтении шага).

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-04
"""

from collections import defaultdict
from typing import Any

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql
from sqlalchemy.dialects.postgresql import JSONB

from app.db.ids import uuid7

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

TS = sa.DateTime(timezone=True)
LOCALE_SQL = "locale IN ('kk', 'ru', 'en')"
LOCALES = ("ru", "kk", "en")  # ru первым: по нему размечаются шаги
INTRO = {"ru": "Введение", "kk": "Кіріспе", "en": "Introduction"}
# до первого заголовка только блок «Цели» — так и называем шаг
GOALS = {"ru": "Цели занятия", "kk": "Сабақ мақсаттары", "en": "Lesson goals"}
STEP_KIND = postgresql.ENUM("theory", "question", name="step_kind", create_type=False)

V_HARD_QUESTIONS_15 = """
CREATE VIEW v_hard_questions AS
SELECT
    qq.id AS question_id,
    qq.quiz_id,
    qq.step_id,
    coalesce(t.answers, 0) + coalesce(s.answers, 0) AS answers,
    coalesce(t.correct, 0) + coalesce(s.correct, 0) AS correct,
    (coalesce(t.correct, 0) + coalesce(s.correct, 0))::numeric
        / nullif(coalesce(t.answers, 0) + coalesce(s.answers, 0), 0) AS correct_ratio
FROM quiz_questions qq
LEFT JOIN (
    SELECT question_id, count(*) AS answers, count(*) FILTER (WHERE is_correct) AS correct
    FROM quiz_answers GROUP BY question_id
) t ON t.question_id = qq.id
LEFT JOIN (
    -- шаг-вопрос: учитывается первая попытка каждого пользователя
    SELECT step_id, count(*) AS answers, count(*) FILTER (WHERE is_correct) AS correct
    FROM (
        SELECT DISTINCT ON (user_id, step_id) step_id, is_correct
        FROM step_answers ORDER BY user_id, step_id, answered_at
    ) first_try
    GROUP BY step_id
) s ON s.step_id = qq.step_id
"""

# как в 0005
V_HARD_QUESTIONS_14 = """
CREATE VIEW v_hard_questions AS
SELECT
    qq.id AS question_id,
    qq.quiz_id,
    count(qa.attempt_id) AS answers,
    count(qa.attempt_id) FILTER (WHERE qa.is_correct) AS correct,
    (count(qa.attempt_id) FILTER (WHERE qa.is_correct))::numeric
        / nullif(count(qa.attempt_id), 0) AS correct_ratio
FROM quiz_questions qq
LEFT JOIN quiz_answers qa ON qa.question_id = qq.id
GROUP BY qq.id, qq.quiz_id
"""


def _chunks(blocks: list[Any]) -> list[tuple[Any | None, list[Any]]]:
    """Делит блоки языка по заголовкам h2: [(заголовок или None, блоки раздела)]."""
    out: list[tuple[Any | None, list[Any]]] = []
    for b in blocks:
        if b.type == "heading" and b.heading_level == 2:
            out.append((b, []))
        elif not out:
            out.append((None, [b]))
        else:
            out[-1][1].append(b)
    return out


def _split_lessons(conn: sa.Connection) -> None:
    blocks = conn.execute(
        sa.text(
            "SELECT id, lesson_id, locale, type::text AS type, heading_level, text, anchor, "
            "callout_kind::text AS callout_kind "
            "FROM lesson_blocks ORDER BY lesson_id, locale, position"
        )
    ).fetchall()
    by_lesson: dict[Any, dict[str, list[Any]]] = defaultdict(lambda: defaultdict(list))
    for b in blocks:
        by_lesson[b.lesson_id][b.locale].append(b)

    mismatched: list[str] = []
    for lesson_id, per_locale in by_lesson.items():
        ref_locale = next(loc for loc in LOCALES if loc in per_locale)
        ref = _chunks(per_locale[ref_locale])
        shape = [h is None for h, _ in ref]  # где «Введение», а где раздел с заголовком
        step_ids = [uuid7() for _ in ref]
        for pos, sid in enumerate(step_ids, start=1):
            conn.execute(
                sa.text(
                    "INSERT INTO lesson_steps (id, lesson_id, position, kind) "
                    "VALUES (:id, :lesson, :pos, 'theory')"
                ),
                {"id": sid, "lesson": lesson_id, "pos": pos},
            )
        for locale, items in per_locale.items():
            chunks = _chunks(items)
            if [h is None for h, _ in chunks] != shape:
                # разметка языка не совпала с русской — всё в первый шаг, заголовки остаются
                mismatched.append(f"{lesson_id} ({locale})")
                for pos, b in enumerate(items, start=1):
                    _move_block(conn, b.id, step_ids[0], pos)
                continue
            for sid, (head, body) in zip(step_ids, chunks, strict=True):
                title = head.text if head is not None else _intro_title(body, locale)
                conn.execute(
                    sa.text(
                        "INSERT INTO lesson_step_translations (step_id, locale, title) "
                        "VALUES (:s, :l, :t)"
                    ),
                    {"s": sid, "l": locale, "t": title},
                )
                if head is not None:
                    # прогресс по разделу переходит на шаг
                    conn.execute(
                        sa.text(
                            "UPDATE lesson_progress SET last_step_id = :s "
                            "WHERE lesson_id = :lesson AND last_anchor = :a"
                        ),
                        {"s": sid, "lesson": lesson_id, "a": head.anchor},
                    )
                    conn.execute(sa.text("DELETE FROM lesson_blocks WHERE id = :id"), {"id": head.id})
                for pos, b in enumerate(body, start=1):
                    _move_block(conn, b.id, sid, pos)
    if mismatched:
        print("0006: разметка шагов не совпала с русской, блоки в первом шаге:", *mismatched)


def _intro_title(body: list[Any], locale: str) -> str:
    only_goals = all(b.type == "callout" and b.callout_kind == "goals" for b in body)
    return GOALS[locale] if only_goals else INTRO[locale]


def _move_block(conn: sa.Connection, block_id: Any, step_id: Any, pos: int) -> None:
    conn.execute(
        sa.text("UPDATE lesson_blocks SET step_id = :s, position = :p WHERE id = :id"),
        {"s": step_id, "p": pos, "id": block_id},
    )


def _selfcheck_to_steps(conn: sa.Connection) -> None:
    quizzes = conn.execute(
        sa.text("SELECT id, lesson_id FROM quizzes WHERE lesson_id IS NOT NULL AND NOT is_control")
    ).fetchall()
    for quiz in quizzes:
        last = conn.execute(
            sa.text("SELECT coalesce(max(position), 0) FROM lesson_steps WHERE lesson_id = :l"),
            {"l": quiz.lesson_id},
        ).scalar_one()
        questions = conn.execute(
            sa.text(
                "SELECT id FROM quiz_questions WHERE quiz_id = :q AND NOT is_hidden ORDER BY position"
            ),
            {"q": quiz.id},
        ).fetchall()
        for i, q in enumerate(questions, start=1):
            sid = uuid7()
            conn.execute(
                sa.text(
                    "INSERT INTO lesson_steps (id, lesson_id, position, kind) "
                    "VALUES (:id, :l, :p, 'question')"
                ),
                {"id": sid, "l": quiz.lesson_id, "p": last + i},
            )
            conn.execute(
                sa.text(
                    "UPDATE quiz_questions SET step_id = :s, quiz_id = NULL, position = NULL "
                    "WHERE id = :q"
                ),
                {"s": sid, "q": q.id},
            )
        # попытки и скрытые вопросы уходят вместе с тестом
        conn.execute(
            sa.text(
                "DELETE FROM quiz_answers WHERE attempt_id IN "
                "(SELECT id FROM quiz_attempts WHERE quiz_id = :q)"
            ),
            {"q": quiz.id},
        )
        conn.execute(sa.text("DELETE FROM quizzes WHERE id = :q"), {"q": quiz.id})


def _carry_progress(conn: sa.Connection) -> None:
    # дочитал или прошёл занятие — все шаги открыты; прошёл — ещё и решены
    conn.execute(
        sa.text(
            "INSERT INTO step_progress (user_id, step_id, viewed_at, solved_at) "
            "SELECT p.user_id, s.id, p.updated_at, "
            "       CASE WHEN p.status = 'completed' AND s.kind = 'question' "
            "            THEN coalesce(p.completed_at, p.updated_at) END "
            "FROM lesson_progress p JOIN lesson_steps s ON s.lesson_id = p.lesson_id "
            "WHERE p.reached_end OR p.status = 'completed'"
        )
    )


def upgrade() -> None:
    conn = op.get_bind()
    STEP_KIND.create(conn)

    # ---------- шаги ----------
    op.create_table(
        "lesson_steps",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("lesson_id", sa.UUID(), nullable=False),
        sa.Column("position", sa.SmallInteger(), nullable=False),
        sa.Column("kind", STEP_KIND, nullable=False),
        sa.Column("created_at", TS, server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", TS, server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["lesson_id"], ["lessons.id"],
                                name=op.f("fk_lesson_steps_lesson_id_lessons"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_lesson_steps")),
        sa.UniqueConstraint("lesson_id", "position", name="uq_lesson_steps_position",
                            deferrable=True, initially="DEFERRED"),
        # цель составного FK из lesson_blocks
        sa.UniqueConstraint("id", "lesson_id", name=op.f("uq_lesson_steps_id_lesson_id")),
    )
    op.create_table(
        "lesson_step_translations",
        sa.Column("step_id", sa.UUID(), nullable=False),
        sa.Column("locale", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.CheckConstraint(LOCALE_SQL, name=op.f("ck_lesson_step_translations_locale")),
        sa.ForeignKeyConstraint(["step_id"], ["lesson_steps.id"],
                                name=op.f("fk_lesson_step_translations_step_id_lesson_steps"),
                                ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("step_id", "locale", name=op.f("pk_lesson_step_translations")),
    )
    op.create_table(
        "lesson_step_contents",
        sa.Column("step_id", sa.UUID(), nullable=False),
        sa.Column("locale", sa.Text(), nullable=False),
        sa.Column("html", sa.Text(), nullable=False),
        sa.Column("built_at", TS, server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(LOCALE_SQL, name=op.f("ck_lesson_step_contents_locale")),
        sa.ForeignKeyConstraint(["step_id"], ["lesson_steps.id"],
                                name=op.f("fk_lesson_step_contents_step_id_lesson_steps"),
                                ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("step_id", "locale", name=op.f("pk_lesson_step_contents")),
    )

    # ---------- прогресс по шагам ----------
    op.create_table(
        "step_progress",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("step_id", sa.UUID(), nullable=False),
        sa.Column("viewed_at", TS, server_default=sa.text("now()"), nullable=False),
        sa.Column("solved_at", TS, nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"],
                                name=op.f("fk_step_progress_user_id_users"), ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["step_id"], ["lesson_steps.id"],
                                name=op.f("fk_step_progress_step_id_lesson_steps"),
                                ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "step_id", name=op.f("pk_step_progress")),
    )
    op.create_index(op.f("ix_step_progress_step_id"), "step_progress", ["step_id"])
    op.create_table(
        "step_answers",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("step_id", sa.UUID(), nullable=False),
        sa.Column("option_id", sa.UUID(), nullable=True),
        sa.Column("text_answer", sa.Text(), nullable=True),
        sa.Column("circuit_definition", JSONB(), nullable=True),
        sa.Column("is_correct", sa.Boolean(), nullable=False),
        sa.Column("answered_at", TS, server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("num_nonnulls(option_id, text_answer, circuit_definition) = 1",
                           name=op.f("ck_step_answers_one_kind")),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"],
                                name=op.f("fk_step_answers_user_id_users"), ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["step_id"], ["lesson_steps.id"],
                                name=op.f("fk_step_answers_step_id_lesson_steps"),
                                ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["option_id"], ["quiz_options.id"],
                                name=op.f("fk_step_answers_option_id_quiz_options"),
                                ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_step_answers")),
    )
    op.create_index("ix_step_answers_last", "step_answers",
                    ["user_id", "step_id", sa.text("answered_at DESC")])
    op.create_index(op.f("ix_step_answers_step_id"), "step_answers", ["step_id"])
    op.create_index(op.f("ix_step_answers_option_id"), "step_answers", ["option_id"])

    # ---------- вопрос шага ----------
    op.alter_column("quiz_questions", "quiz_id", existing_type=sa.UUID(), nullable=True)
    op.alter_column("quiz_questions", "position", existing_type=sa.SmallInteger(), nullable=True)
    op.add_column("quiz_questions", sa.Column("step_id", sa.UUID(), nullable=True))
    op.create_foreign_key(
        op.f("fk_quiz_questions_step_id_lesson_steps"), "quiz_questions", "lesson_steps",
        ["step_id"], ["id"], ondelete="CASCADE",
    )
    op.create_unique_constraint(op.f("uq_quiz_questions_step_id"), "quiz_questions", ["step_id"])
    op.create_check_constraint(
        op.f("ck_quiz_questions_one_owner"), "quiz_questions", "num_nonnulls(quiz_id, step_id) = 1"
    )
    op.create_check_constraint(
        op.f("ck_quiz_questions_position_in_quiz"), "quiz_questions",
        "(quiz_id IS NULL) = (position IS NULL)",
    )

    # ---------- блоки в шагах ----------
    op.add_column("lesson_blocks", sa.Column("step_id", sa.UUID(), nullable=True))
    op.drop_constraint("uq_lesson_blocks_position", "lesson_blocks", type_="unique")
    op.add_column("lesson_progress", sa.Column("last_step_id", sa.UUID(), nullable=True))

    _split_lessons(conn)
    _selfcheck_to_steps(conn)
    _carry_progress(conn)

    op.alter_column("lesson_blocks", "step_id", existing_type=sa.UUID(), nullable=False)
    op.create_foreign_key(
        op.f("fk_lesson_blocks_step_id_lesson_steps"), "lesson_blocks", "lesson_steps",
        ["step_id", "lesson_id"], ["id", "lesson_id"], ondelete="CASCADE",
    )
    op.create_index(op.f("ix_lesson_blocks_step_id"), "lesson_blocks", ["step_id", "lesson_id"])
    op.create_unique_constraint(
        "uq_lesson_blocks_position", "lesson_blocks", ["step_id", "locale", "position"],
        deferrable=True, initially="DEFERRED",
    )

    # ---------- тест занятия — только контрольный ----------
    op.create_check_constraint(
        op.f("ck_quizzes_lesson_quiz_control"), "quizzes", "lesson_id IS NULL OR is_control"
    )

    # ---------- прогресс занятия ----------
    op.create_foreign_key(
        op.f("fk_lesson_progress_last_step_id_lesson_steps"), "lesson_progress", "lesson_steps",
        ["last_step_id"], ["id"], ondelete="SET NULL",
    )
    op.create_index(op.f("ix_lesson_progress_last_step_id"), "lesson_progress", ["last_step_id"])
    op.drop_column("lesson_progress", "last_anchor")
    op.drop_column("lesson_progress", "reached_end")

    # ---------- кеш: HTML у шагов, у занятия — только поиск ----------
    op.drop_column("lesson_contents", "html")
    op.drop_column("lesson_contents", "toc")

    op.execute("DROP VIEW IF EXISTS v_hard_questions")
    op.execute(V_HARD_QUESTIONS_15)


def _merge_lessons(conn: sa.Connection) -> None:
    """Шаги теории снова в одну последовательность блоков; название шага — заголовок h2."""
    steps = conn.execute(
        sa.text(
            "SELECT s.id, s.lesson_id, s.position FROM lesson_steps s "
            "WHERE s.kind = 'theory' ORDER BY s.lesson_id, s.position"
        )
    ).fetchall()
    titles = {
        (t.step_id, t.locale): t.title
        for t in conn.execute(
            sa.text("SELECT step_id, locale, title FROM lesson_step_translations")
        ).fetchall()
    }
    blocks: dict[tuple[Any, str], list[Any]] = defaultdict(list)
    for b in conn.execute(
        sa.text("SELECT id, step_id, locale FROM lesson_blocks ORDER BY step_id, locale, position")
    ).fetchall():
        blocks[(b.step_id, b.locale)].append(b.id)

    pos: dict[tuple[Any, str], int] = defaultdict(int)
    for s in steps:
        for locale in LOCALES:
            ids = blocks.get((s.id, locale), [])
            title = titles.get((s.id, locale))
            if not ids and title is None:
                continue
            key = (s.lesson_id, locale)
            # «Введение» в начале занятия было текстом до первого заголовка
            if title is not None and not (s.position == 1 and title in (INTRO[locale], GOALS[locale])):
                pos[key] += 1
                anchor = f"step-{s.position}"
                conn.execute(
                    sa.text(
                        "INSERT INTO lesson_blocks (id, lesson_id, step_id, locale, position, "
                        "type, text, heading_level, anchor) VALUES (:id, :l, :s, :loc, :p, "
                        "'heading', :t, 2, :a)"
                    ),
                    {"id": uuid7(), "l": s.lesson_id, "s": s.id, "loc": locale, "p": pos[key],
                     "t": title, "a": anchor},
                )
                conn.execute(
                    sa.text(
                        "UPDATE lesson_progress SET last_anchor = :a "
                        "WHERE lesson_id = :l AND last_step_id = :s"
                    ),
                    {"a": anchor, "l": s.lesson_id, "s": s.id},
                )
            for bid in ids:
                pos[key] += 1
                conn.execute(
                    sa.text("UPDATE lesson_blocks SET position = :p WHERE id = :id"),
                    {"p": pos[key], "id": bid},
                )


def _steps_to_selfcheck(conn: sa.Connection) -> None:
    lessons = conn.execute(
        sa.text("SELECT DISTINCT lesson_id FROM lesson_steps WHERE kind = 'question'")
    ).scalars().all()
    for lesson_id in lessons:
        has_quiz = conn.execute(
            sa.text("SELECT 1 FROM quizzes WHERE lesson_id = :l"), {"l": lesson_id}
        ).first()
        if has_quiz:
            # у занятия уже есть контрольный тест, второго теста в старой схеме нет
            print(f"0006 downgrade: вопросы шагов занятия {lesson_id} удалены")
            conn.execute(
                sa.text(
                    "DELETE FROM quiz_questions WHERE step_id IN "
                    "(SELECT id FROM lesson_steps WHERE lesson_id = :l)"
                ),
                {"l": lesson_id},
            )
            continue
        quiz_id = uuid7()
        conn.execute(
            sa.text("INSERT INTO quizzes (id, lesson_id) VALUES (:id, :l)"),
            {"id": quiz_id, "l": lesson_id},
        )
        conn.execute(
            sa.text(
                "UPDATE quiz_questions q SET quiz_id = :quiz, position = n.pos, step_id = NULL "
                "FROM (SELECT id, row_number() OVER (ORDER BY position) AS pos "
                "      FROM lesson_steps WHERE lesson_id = :l AND kind = 'question') n "
                "WHERE n.id = q.step_id"
            ),
            {"quiz": quiz_id, "l": lesson_id},
        )


def downgrade() -> None:
    conn = op.get_bind()
    op.execute("DROP VIEW IF EXISTS v_hard_questions")

    op.add_column("lesson_contents", sa.Column("html", sa.Text(), nullable=False,
                                               server_default=""))
    op.add_column("lesson_contents", sa.Column("toc", JSONB(), nullable=False,
                                               server_default=sa.text("'[]'::jsonb")))
    op.alter_column("lesson_contents", "html", server_default=None)
    op.alter_column("lesson_contents", "toc", server_default=None)

    op.add_column("lesson_progress", sa.Column("last_anchor", sa.Text(), nullable=True))
    op.add_column("lesson_progress", sa.Column("reached_end", sa.Boolean(), nullable=False,
                                               server_default="false"))
    # дочитал — открыл все шаги теории занятия
    op.execute(
        "UPDATE lesson_progress p SET reached_end = true WHERE EXISTS "
        "(SELECT 1 FROM lesson_steps s WHERE s.lesson_id = p.lesson_id) AND NOT EXISTS "
        "(SELECT 1 FROM lesson_steps s WHERE s.lesson_id = p.lesson_id AND s.kind = 'theory' "
        " AND NOT EXISTS (SELECT 1 FROM step_progress sp "
        "                 WHERE sp.step_id = s.id AND sp.user_id = p.user_id))"
    )

    op.drop_constraint(op.f("ck_quizzes_lesson_quiz_control"), "quizzes", type_="check")
    op.drop_constraint("uq_lesson_blocks_position", "lesson_blocks", type_="unique")
    _merge_lessons(conn)
    _steps_to_selfcheck(conn)
    op.create_unique_constraint(
        "uq_lesson_blocks_position", "lesson_blocks", ["lesson_id", "locale", "position"],
        deferrable=True, initially="DEFERRED",
    )

    op.drop_index(op.f("ix_lesson_progress_last_step_id"), table_name="lesson_progress")
    op.drop_constraint(op.f("fk_lesson_progress_last_step_id_lesson_steps"), "lesson_progress",
                       type_="foreignkey")
    op.drop_column("lesson_progress", "last_step_id")

    op.drop_index(op.f("ix_lesson_blocks_step_id"), table_name="lesson_blocks")
    op.drop_constraint(op.f("fk_lesson_blocks_step_id_lesson_steps"), "lesson_blocks",
                       type_="foreignkey")
    op.drop_column("lesson_blocks", "step_id")

    op.drop_constraint(op.f("ck_quiz_questions_position_in_quiz"), "quiz_questions", type_="check")
    op.drop_constraint(op.f("ck_quiz_questions_one_owner"), "quiz_questions", type_="check")
    op.drop_constraint(op.f("uq_quiz_questions_step_id"), "quiz_questions", type_="unique")
    op.drop_constraint(op.f("fk_quiz_questions_step_id_lesson_steps"), "quiz_questions",
                       type_="foreignkey")
    op.drop_column("quiz_questions", "step_id")
    op.alter_column("quiz_questions", "position", existing_type=sa.SmallInteger(), nullable=False)
    op.alter_column("quiz_questions", "quiz_id", existing_type=sa.UUID(), nullable=False)

    op.drop_table("step_answers")
    op.drop_index(op.f("ix_step_progress_step_id"), table_name="step_progress")
    op.drop_table("step_progress")
    op.drop_table("lesson_step_contents")
    op.drop_table("lesson_step_translations")
    op.drop_table("lesson_steps")
    STEP_KIND.drop(conn)

    op.execute(V_HARD_QUESTIONS_14)
