"""Права на /admin/* (ТЗ бэкенда, раздел 5, «Преподаватель (1.7)»).

Одна функция `can(user, action, course)` решает, можно ли действие. Администратору можно всё,
кроме отправки на проверку (это действие преподавателя). Преподаватель работает только со своими
курсами (`owner_id`), и править курс можно, пока он не «На проверке». `authorize_course`
превращает отказ в ошибку: чужой курс — 404 (как несуществующий), курс на проверке — 409,
остальное — 403.
"""

import uuid
from typing import Literal

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.models import Discipline, User
from app.models.common import PublishStatus, UserRole

Action = Literal[
    "course.read",  # читать курс, модули, занятия, шаги, предпросмотр
    "course.edit",  # править курс и всё внутри него
    "course.delete",  # удалить курс
    "course.submit_review",  # отправить на проверку
]


def on_review(course: Discipline) -> bool:
    return course.review_requested_at is not None


def can(user: User, action: Action, course: Discipline) -> bool:
    if user.role == UserRole.admin:
        return action != "course.submit_review"
    if user.role != UserRole.teacher or course.owner_id != user.id:
        return False
    match action:
        case "course.read":
            return True
        case "course.edit":
            return not on_review(course)
        case "course.delete":
            # курс, который уже публиковался, у преподавателя не удаляется
            return not on_review(course) and course.published_at is None
        case "course.submit_review":
            return not on_review(course) and course.status == PublishStatus.draft
    return False


def can_create_course(user: User) -> bool:
    return user.role == UserRole.admin or (
        user.role == UserRole.teacher and user.can_create_courses
    )


def authorize(user: User, action: Action, course: Discipline) -> None:
    """Бросает 404 / 409 / 403, если действие недопустимо."""
    if can(user, action, course):
        return
    if user.role != UserRole.admin:
        if user.role != UserRole.teacher or course.owner_id != user.id:
            if user.role == UserRole.teacher:
                raise AppError(404, "NOT_FOUND", "Discipline not found")
            raise AppError(403, "FORBIDDEN", "Not enough rights")
        if on_review(course) and action != "course.read":
            raise AppError(409, "COURSE_ON_REVIEW", "Course is on review and cannot be changed")
    raise AppError(403, "FORBIDDEN", "Not enough rights")


async def authorize_course(
    session: AsyncSession, user: User, action: Action, discipline_id: uuid.UUID
) -> Discipline:
    """Загрузить курс (не удалённый) и проверить право на действие."""
    course = await session.get(Discipline, discipline_id)
    if course is None or course.deleted_at is not None:
        raise AppError(404, "NOT_FOUND", "Discipline not found")
    authorize(user, action, course)
    return course
