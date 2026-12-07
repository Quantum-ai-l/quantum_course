"""БД 1.3: прогресс занятия и представления для кабинета

- lesson_progress.reached_end — пользователь дошёл до конца страницы. Занятие пройдено,
  когда дошёл до конца и завершил тест (если он есть); тест может быть сдан позже,
  поэтому факт «дочитал» хранится отдельно от статуса;
- v_discipline_progress — прогресс пользователя по дисциплине (кабинет, профиль);
- v_hard_questions — доля верных ответов по вопросу (для администратора).

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-03
"""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

V_DISCIPLINE_PROGRESS = """
CREATE VIEW v_discipline_progress AS
WITH lessons_pub AS (
    SELECT l.id, l.discipline_id
    FROM lessons l
    WHERE l.status = 'published' AND l.deleted_at IS NULL
),
best AS (
    -- лучшая завершённая попытка по каждому тесту занятия
    SELECT a.user_id, q.lesson_id, max(a.score::numeric / nullif(a.max_score, 0)) AS ratio
    FROM quiz_attempts a
    JOIN quizzes q ON q.id = a.quiz_id AND q.lesson_id IS NOT NULL
    WHERE a.finished_at IS NOT NULL
    GROUP BY a.user_id, q.lesson_id
)
SELECT
    e.user_id,
    e.discipline_id,
    (SELECT count(*) FROM lessons_pub lp WHERE lp.discipline_id = e.discipline_id)
        AS lessons_total,
    (SELECT count(*) FROM lesson_progress p
        JOIN lessons_pub lp ON lp.id = p.lesson_id
        WHERE p.user_id = e.user_id AND lp.discipline_id = e.discipline_id
          AND p.status = 'completed') AS lessons_completed,
    (SELECT avg(b.ratio) FROM best b
        JOIN lessons_pub lp ON lp.id = b.lesson_id
        WHERE b.user_id = e.user_id AND lp.discipline_id = e.discipline_id) AS quiz_avg,
    (SELECT count(*) FROM lab_submissions s
        JOIN labs lb ON lb.id = s.lab_id
        WHERE s.user_id = e.user_id AND lb.discipline_id = e.discipline_id
          AND s.status = 'accepted') AS labs_accepted,
    (SELECT max(p.updated_at) FROM lesson_progress p
        JOIN lessons_pub lp ON lp.id = p.lesson_id
        WHERE p.user_id = e.user_id AND lp.discipline_id = e.discipline_id) AS last_activity
FROM enrollments e
"""

V_HARD_QUESTIONS = """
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


def upgrade() -> None:
    op.add_column(
        "lesson_progress",
        sa.Column("reached_end", sa.Boolean(), nullable=False, server_default="false"),
    )
    op.execute(V_DISCIPLINE_PROGRESS)
    op.execute(V_HARD_QUESTIONS)


def downgrade() -> None:
    op.execute("DROP VIEW IF EXISTS v_hard_questions")
    op.execute("DROP VIEW IF EXISTS v_discipline_progress")
    op.drop_column("lesson_progress", "reached_end")
