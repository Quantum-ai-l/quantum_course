"""БД 1.7: преподаватель — автор курсов; удалены заготовки групп и ручной проверки

- users: can_create_courses, course_limit и их CHECK-и;
- disciplines: review_requested_at (+CHECK), review_comment (индекс по owner_id уже есть с 0002);
- удалены таблицы groups, group_members, lab_assignments, lab_questions (+переводы),
  lab_criteria (+переводы), lab_answers, lab_scores;
- удалены колонки enrollments.group_id, device_slots.group_id, labs.max_score,
  lab_submissions.assignment_id / total_score / teacher_comment / grader_id / submitted_at /
  graded_at;
- submission_status: остаются draft и accepted (строки submitted/returned → draft).

Таблицы пустые, данных не теряется. Откат возвращает всё в прежнем виде (пустым).

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-05
"""

import importlib.util
from pathlib import Path

import sqlalchemy as sa
from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None

TS = sa.DateTime(timezone=True)


def _view_sql() -> str:
    """Представление прогресса зависит от lab_submissions.status — берём его текст из 0004."""
    path = Path(__file__).with_name("0004_progress_views.py")
    spec = importlib.util.spec_from_file_location("migration_0004", path)
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return str(module.V_DISCIPLINE_PROGRESS)


def _recreate_submission_status(values: tuple[str, ...]) -> None:
    """Пересоздать enum submission_status; представление на время снимается."""
    op.execute("DROP VIEW IF EXISTS v_discipline_progress")
    op.execute("ALTER TABLE lab_submissions ALTER COLUMN status DROP DEFAULT")
    op.execute("ALTER TYPE submission_status RENAME TO submission_status_old")
    literals = ", ".join(f"'{v}'" for v in values)
    op.execute(f"CREATE TYPE submission_status AS ENUM ({literals})")
    op.execute(
        "ALTER TABLE lab_submissions ALTER COLUMN status TYPE submission_status "
        "USING status::text::submission_status"
    )
    op.execute("ALTER TABLE lab_submissions ALTER COLUMN status SET DEFAULT 'draft'")
    op.execute("DROP TYPE submission_status_old")
    op.execute(_view_sql())


def upgrade() -> None:
    # ---------- новые поля ----------
    op.add_column(
        "users",
        sa.Column("can_create_courses", sa.Boolean(), server_default="false", nullable=False),
    )
    op.add_column("users", sa.Column("course_limit", sa.SmallInteger(), nullable=True))
    op.create_check_constraint(
        op.f("ck_users_can_create_courses_role"), "users",
        "NOT can_create_courses OR role IN ('teacher', 'admin')",
    )
    op.create_check_constraint(
        op.f("ck_users_course_limit_positive"), "users",
        "course_limit IS NULL OR course_limit >= 1",
    )
    op.add_column("disciplines", sa.Column("review_requested_at", TS, nullable=True))
    op.add_column("disciplines", sa.Column("review_comment", sa.Text(), nullable=True))
    op.create_check_constraint(
        op.f("ck_disciplines_review_only_draft"), "disciplines",
        "review_requested_at IS NULL OR status = 'draft'",
    )

    # ---------- удаление заготовок ----------
    for table in (
        "lab_scores", "lab_answers", "lab_criterion_translations", "lab_question_translations",
        "lab_criteria", "lab_questions",
    ):
        op.drop_table(table)

    op.drop_column("lab_submissions", "assignment_id")  # снимает FK и индекс
    for col in ("total_score", "teacher_comment", "grader_id", "submitted_at", "graded_at"):
        op.drop_column("lab_submissions", col)
    op.drop_table("lab_assignments")

    op.drop_column("enrollments", "group_id")
    op.drop_column("device_slots", "group_id")
    op.drop_table("group_members")
    op.drop_table("groups")
    op.drop_column("labs", "max_score")

    # ---------- submission_status: только draft и accepted ----------
    op.execute("UPDATE lab_submissions SET status = 'draft' WHERE status IN ('submitted', 'returned')")
    _recreate_submission_status(("draft", "accepted"))


def downgrade() -> None:
    _recreate_submission_status(("draft", "submitted", "returned", "accepted"))

    # ---------- группы ----------
    op.create_table(
        "groups",
        sa.Column("code", sa.Text(), nullable=False),
        sa.Column("faculty", sa.Text(), nullable=False),
        sa.Column("admission_year", sa.SmallInteger(), nullable=True),
        sa.Column("curator_id", sa.UUID(), nullable=True),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", TS, server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(
            ["curator_id"], ["users.id"], name=op.f("fk_groups_curator_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_groups")),
        sa.UniqueConstraint("code", name=op.f("uq_groups_code")),
    )
    op.create_index(op.f("ix_groups_curator_id"), "groups", ["curator_id"])
    op.create_table(
        "group_members",
        sa.Column("group_id", sa.UUID(), nullable=False),
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("joined_at", TS, server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(
            ["group_id"], ["groups.id"], name=op.f("fk_group_members_group_id_groups"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_group_members_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("group_id", "user_id", name=op.f("pk_group_members")),
    )
    op.create_index(op.f("ix_group_members_user_id"), "group_members", ["user_id"])

    op.add_column("labs", sa.Column("max_score", sa.SmallInteger(), nullable=True))
    op.add_column("device_slots", sa.Column("group_id", sa.UUID(), nullable=True))
    op.create_foreign_key(
        op.f("fk_device_slots_group_id_groups"), "device_slots", "groups", ["group_id"], ["id"],
        ondelete="SET NULL",
    )
    op.create_index(op.f("ix_device_slots_group_id"), "device_slots", ["group_id"])
    op.add_column("enrollments", sa.Column("group_id", sa.UUID(), nullable=True))
    op.create_foreign_key(
        op.f("fk_enrollments_group_id_groups"), "enrollments", "groups", ["group_id"], ["id"],
        ondelete="SET NULL",
    )
    op.create_index(op.f("ix_enrollments_group_id"), "enrollments", ["group_id"])

    # ---------- назначения и ручная проверка ----------
    op.create_table(
        "lab_assignments",
        sa.Column("lab_id", sa.UUID(), nullable=False),
        sa.Column("group_id", sa.UUID(), nullable=False),
        sa.Column("teacher_id", sa.UUID(), nullable=True),
        sa.Column("opens_at", TS, nullable=False),
        sa.Column("due_at", TS, nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("created_at", TS, server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("due_at > opens_at", name=op.f("ck_lab_assignments_time_order")),
        sa.ForeignKeyConstraint(
            ["group_id"], ["groups.id"], name=op.f("fk_lab_assignments_group_id_groups"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["lab_id"], ["labs.id"], name=op.f("fk_lab_assignments_lab_id_labs"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["teacher_id"], ["users.id"], name=op.f("fk_lab_assignments_teacher_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_lab_assignments")),
        sa.UniqueConstraint("lab_id", "group_id", name=op.f("uq_lab_assignments_lab_id_group_id")),
    )
    op.create_index(op.f("ix_lab_assignments_group_id"), "lab_assignments", ["group_id"])
    op.create_index(op.f("ix_lab_assignments_teacher_id"), "lab_assignments", ["teacher_id"])

    op.add_column("lab_submissions", sa.Column("assignment_id", sa.UUID(), nullable=True))
    op.add_column("lab_submissions", sa.Column("total_score", sa.SmallInteger(), nullable=True))
    op.add_column("lab_submissions", sa.Column("teacher_comment", sa.Text(), nullable=True))
    op.add_column("lab_submissions", sa.Column("grader_id", sa.UUID(), nullable=True))
    op.add_column("lab_submissions", sa.Column("submitted_at", TS, nullable=True))
    op.add_column("lab_submissions", sa.Column("graded_at", TS, nullable=True))
    op.create_foreign_key(
        op.f("fk_lab_submissions_assignment_id_lab_assignments"), "lab_submissions",
        "lab_assignments", ["assignment_id"], ["id"], ondelete="SET NULL",
    )
    op.create_foreign_key(
        op.f("fk_lab_submissions_grader_id_users"), "lab_submissions", "users", ["grader_id"],
        ["id"], ondelete="SET NULL",
    )
    op.create_index(op.f("ix_lab_submissions_assignment_id"), "lab_submissions", ["assignment_id"])
    op.create_index(op.f("ix_lab_submissions_grader_id"), "lab_submissions", ["grader_id"])

    op.create_table(
        "lab_criteria",
        sa.Column("lab_id", sa.UUID(), nullable=False),
        sa.Column("position", sa.SmallInteger(), nullable=False),
        sa.Column("max_points", sa.SmallInteger(), nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.CheckConstraint("max_points > 0", name=op.f("ck_lab_criteria_max_points_positive")),
        sa.ForeignKeyConstraint(
            ["lab_id"], ["labs.id"], name=op.f("fk_lab_criteria_lab_id_labs"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_lab_criteria")),
        sa.UniqueConstraint("lab_id", "position", name=op.f("uq_lab_criteria_lab_id_position")),
    )
    op.create_table(
        "lab_questions",
        sa.Column("lab_id", sa.UUID(), nullable=False),
        sa.Column("position", sa.SmallInteger(), nullable=False),
        sa.Column("id", sa.UUID(), nullable=False),
        sa.ForeignKeyConstraint(
            ["lab_id"], ["labs.id"], name=op.f("fk_lab_questions_lab_id_labs"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_lab_questions")),
        sa.UniqueConstraint("lab_id", "position", name=op.f("uq_lab_questions_lab_id_position")),
    )
    op.create_table(
        "lab_criterion_translations",
        sa.Column("criterion_id", sa.UUID(), nullable=False),
        sa.Column("locale", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.CheckConstraint(
            "locale IN ('kk', 'ru', 'en')", name=op.f("ck_lab_criterion_translations_locale")
        ),
        sa.ForeignKeyConstraint(
            ["criterion_id"], ["lab_criteria.id"],
            name=op.f("fk_lab_criterion_translations_criterion_id_lab_criteria"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("criterion_id", "locale", name=op.f("pk_lab_criterion_translations")),
    )
    op.create_table(
        "lab_question_translations",
        sa.Column("question_id", sa.UUID(), nullable=False),
        sa.Column("locale", sa.Text(), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.CheckConstraint(
            "locale IN ('kk', 'ru', 'en')", name=op.f("ck_lab_question_translations_locale")
        ),
        sa.ForeignKeyConstraint(
            ["question_id"], ["lab_questions.id"],
            name=op.f("fk_lab_question_translations_question_id_lab_questions"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("question_id", "locale", name=op.f("pk_lab_question_translations")),
    )
    op.create_table(
        "lab_answers",
        sa.Column("submission_id", sa.UUID(), nullable=False),
        sa.Column("question_id", sa.UUID(), nullable=False),
        sa.Column("answer", sa.Text(), nullable=False),
        sa.Column("updated_at", TS, server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(
            ["question_id"], ["lab_questions.id"],
            name=op.f("fk_lab_answers_question_id_lab_questions"), ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["submission_id"], ["lab_submissions.id"],
            name=op.f("fk_lab_answers_submission_id_lab_submissions"), ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("submission_id", "question_id", name=op.f("pk_lab_answers")),
    )
    op.create_index(op.f("ix_lab_answers_question_id"), "lab_answers", ["question_id"])
    op.create_table(
        "lab_scores",
        sa.Column("submission_id", sa.UUID(), nullable=False),
        sa.Column("criterion_id", sa.UUID(), nullable=False),
        sa.Column("points", sa.SmallInteger(), nullable=False),
        sa.CheckConstraint("points >= 0", name=op.f("ck_lab_scores_points_non_negative")),
        sa.ForeignKeyConstraint(
            ["criterion_id"], ["lab_criteria.id"],
            name=op.f("fk_lab_scores_criterion_id_lab_criteria"), ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["submission_id"], ["lab_submissions.id"],
            name=op.f("fk_lab_scores_submission_id_lab_submissions"), ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("submission_id", "criterion_id", name=op.f("pk_lab_scores")),
    )
    op.create_index(op.f("ix_lab_scores_criterion_id"), "lab_scores", ["criterion_id"])

    # ---------- новые поля ----------
    op.drop_constraint(op.f("ck_disciplines_review_only_draft"), "disciplines", type_="check")
    op.drop_column("disciplines", "review_comment")
    op.drop_column("disciplines", "review_requested_at")
    op.drop_constraint(op.f("ck_users_course_limit_positive"), "users", type_="check")
    op.drop_constraint(op.f("ck_users_can_create_courses_role"), "users", type_="check")
    op.drop_column("users", "course_limit")
    op.drop_column("users", "can_create_courses")
