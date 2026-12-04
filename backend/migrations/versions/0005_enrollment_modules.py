"""БД 1.4: запись на курс, модуль для ознакомления, модули по порядку, контрольные задания

- disciplines.sequential — «модули по порядку» (по умолчанию включено);
- modules.is_preview — модуль открыт для ознакомления (гостю и незаписанному); у модуля 1 — true;
  lessons.is_preview удаляется (ознакомление теперь по модулю, а не по занятию);
- quizzes: module_id, position, is_control — отдельное контрольное задание модуля
  или отметка «контрольный» у теста занятия; quiz_translations — название задания;
- quiz_questions: kind single / text / circuit, circuit_id — эталонная схема вопроса «собери схему»;
- quiz_accepted_answers — правильные ответы вопроса «короткий ответ»;
- quiz_answers: ответ одного вида — вариант, текст или схема;
- module_progress — какие модули открыты пользователю и какие пройдены.

Уже записанным пользователям открываются все модули курса (контрольных заданий до этой
миграции нет). Отметку «пройден» модуль получает при пересчёте — по заданиям.

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-04
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None

TS = sa.DateTime(timezone=True)
LOCALE_SQL = "locale IN ('kk', 'ru', 'en')"

V_HARD_QUESTIONS_OLD = """
CREATE VIEW v_hard_questions AS
SELECT
    qq.id AS question_id,
    qq.quiz_id,
    count(qa.option_id) AS answers,
    count(qa.option_id) FILTER (WHERE qa.is_correct) AS correct,
    (count(qa.option_id) FILTER (WHERE qa.is_correct))::numeric
        / nullif(count(qa.option_id), 0) AS correct_ratio
FROM quiz_questions qq
LEFT JOIN quiz_answers qa ON qa.question_id = qq.id
GROUP BY qq.id, qq.quiz_id
"""

# ответ теперь может быть без варианта (текст или схема) — считаем по попыткам
V_HARD_QUESTIONS = """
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


def upgrade() -> None:
    # ---------- курс и модули ----------
    op.add_column(
        "disciplines",
        sa.Column("sequential", sa.Boolean(), nullable=False, server_default="true"),
    )
    op.add_column(
        "modules", sa.Column("is_preview", sa.Boolean(), nullable=False, server_default="false")
    )
    op.execute("UPDATE modules SET is_preview = true WHERE number = 1")
    op.drop_column("lessons", "is_preview")

    # ---------- задания модуля ----------
    op.add_column("quizzes", sa.Column("module_id", sa.UUID(), nullable=True))
    op.add_column("quizzes", sa.Column("position", sa.SmallInteger(), nullable=True))
    op.add_column(
        "quizzes", sa.Column("is_control", sa.Boolean(), nullable=False, server_default="false")
    )
    op.create_foreign_key(
        op.f("fk_quizzes_module_id_modules"), "quizzes", "modules",
        ["module_id"], ["id"], ondelete="CASCADE",
    )
    op.create_index(op.f("ix_quizzes_module_id"), "quizzes", ["module_id"])
    op.create_unique_constraint(
        op.f("uq_quizzes_module_id_position"), "quizzes", ["module_id", "position"]
    )
    op.drop_constraint(op.f("ck_quizzes_one_owner"), "quizzes", type_="check")
    op.create_check_constraint(
        op.f("ck_quizzes_one_owner"), "quizzes", "num_nonnulls(lesson_id, lab_id, module_id) = 1"
    )
    op.create_check_constraint(
        op.f("ck_quizzes_module_task_control"), "quizzes", "module_id IS NULL OR is_control"
    )
    op.create_table(
        "quiz_translations",
        sa.Column("quiz_id", sa.UUID(), nullable=False),
        sa.Column("locale", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.CheckConstraint(LOCALE_SQL, name=op.f("ck_quiz_translations_locale")),
        sa.ForeignKeyConstraint(["quiz_id"], ["quizzes.id"],
                                name=op.f("fk_quiz_translations_quiz_id_quizzes"),
                                ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("quiz_id", "locale", name=op.f("pk_quiz_translations")),
    )

    # ---------- типы вопросов ----------
    op.add_column("quiz_questions", sa.Column("circuit_id", sa.UUID(), nullable=True))
    op.create_foreign_key(
        op.f("fk_quiz_questions_circuit_id_circuits"), "quiz_questions", "circuits",
        ["circuit_id"], ["id"], ondelete="RESTRICT",
    )
    op.create_check_constraint(
        op.f("ck_quiz_questions_kind"), "quiz_questions", "kind IN ('single', 'text', 'circuit')"
    )
    op.create_check_constraint(
        op.f("ck_quiz_questions_circuit_ref"), "quiz_questions",
        "(kind = 'circuit') = (circuit_id IS NOT NULL)",
    )
    op.create_table(
        "quiz_accepted_answers",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("question_id", sa.UUID(), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("locale", sa.Text(), nullable=True),
        sa.CheckConstraint(
            "locale IS NULL OR " + LOCALE_SQL, name=op.f("ck_quiz_accepted_answers_locale")
        ),
        sa.ForeignKeyConstraint(["question_id"], ["quiz_questions.id"],
                                name=op.f("fk_quiz_accepted_answers_question_id_quiz_questions"),
                                ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_quiz_accepted_answers")),
        sa.UniqueConstraint("question_id", "locale", "text",
                            name=op.f("uq_quiz_accepted_answers_question_id_locale_text"),
                            postgresql_nulls_not_distinct=True),
    )

    # ---------- ответы ----------
    op.execute("DROP VIEW IF EXISTS v_hard_questions")
    op.alter_column("quiz_answers", "option_id", existing_type=sa.UUID(), nullable=True)
    op.add_column("quiz_answers", sa.Column("text_answer", sa.Text(), nullable=True))
    op.add_column("quiz_answers", sa.Column("circuit_definition", JSONB(), nullable=True))
    op.create_check_constraint(
        op.f("ck_quiz_answers_one_kind"), "quiz_answers",
        "num_nonnulls(option_id, text_answer, circuit_definition) = 1",
    )
    op.execute(V_HARD_QUESTIONS)

    # ---------- открытые модули ----------
    op.create_table(
        "module_progress",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("module_id", sa.UUID(), nullable=False),
        sa.Column("unlocked_at", TS, server_default=sa.text("now()"), nullable=False),
        sa.Column("completed_at", TS, nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"],
                                name=op.f("fk_module_progress_user_id_users"), ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["module_id"], ["modules.id"],
                                name=op.f("fk_module_progress_module_id_modules"),
                                ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "module_id", name=op.f("pk_module_progress")),
    )
    op.create_index(op.f("ix_module_progress_module_id"), "module_progress", ["module_id"])
    op.execute(
        "INSERT INTO module_progress (user_id, module_id, unlocked_at, completed_at) "
        "SELECT e.user_id, m.id, e.enrolled_at, NULL "
        "FROM enrollments e JOIN modules m ON m.discipline_id = e.discipline_id"
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_module_progress_module_id"), table_name="module_progress")
    op.drop_table("module_progress")

    op.execute("DROP VIEW IF EXISTS v_hard_questions")
    # ответы текстом и схемой в старой схеме не помещаются
    op.execute("DELETE FROM quiz_answers WHERE option_id IS NULL")
    op.drop_constraint(op.f("ck_quiz_answers_one_kind"), "quiz_answers", type_="check")
    op.drop_column("quiz_answers", "circuit_definition")
    op.drop_column("quiz_answers", "text_answer")
    op.alter_column("quiz_answers", "option_id", existing_type=sa.UUID(), nullable=False)
    op.execute(V_HARD_QUESTIONS_OLD)

    op.drop_table("quiz_accepted_answers")
    op.execute("DELETE FROM quiz_questions WHERE kind <> 'single'")
    op.drop_constraint(op.f("ck_quiz_questions_circuit_ref"), "quiz_questions", type_="check")
    op.drop_constraint(op.f("ck_quiz_questions_kind"), "quiz_questions", type_="check")
    op.drop_constraint(
        op.f("fk_quiz_questions_circuit_id_circuits"), "quiz_questions", type_="foreignkey"
    )
    op.drop_column("quiz_questions", "circuit_id")

    op.drop_table("quiz_translations")
    op.execute("DELETE FROM quizzes WHERE module_id IS NOT NULL")
    op.drop_constraint(op.f("ck_quizzes_module_task_control"), "quizzes", type_="check")
    op.drop_constraint(op.f("ck_quizzes_one_owner"), "quizzes", type_="check")
    op.create_check_constraint(
        op.f("ck_quizzes_one_owner"), "quizzes", "num_nonnulls(lesson_id, lab_id) = 1"
    )
    op.drop_constraint(op.f("uq_quizzes_module_id_position"), "quizzes", type_="unique")
    op.drop_index(op.f("ix_quizzes_module_id"), table_name="quizzes")
    op.drop_constraint(op.f("fk_quizzes_module_id_modules"), "quizzes", type_="foreignkey")
    op.drop_column("quizzes", "is_control")
    op.drop_column("quizzes", "position")
    op.drop_column("quizzes", "module_id")

    op.add_column(
        "lessons", sa.Column("is_preview", sa.Boolean(), nullable=False, server_default="false")
    )
    op.execute(
        "UPDATE lessons l SET is_preview = true FROM modules m "
        "WHERE m.id = l.module_id AND m.is_preview"
    )
    op.drop_column("modules", "is_preview")
    op.drop_column("disciplines", "sequential")
