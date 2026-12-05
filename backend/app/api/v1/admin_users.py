"""Пользователи в админке и «кто я» (ТЗ бэкенда, раздел 5 и 8; БД 1.7).

Роль, разрешение «Может создавать курсы», лимит, доступ в лабораторию и блокировку меняет
только администратор. `/admin/me` доступен и преподавателю — по нему фронтенд строит меню.
"""

import uuid
from datetime import UTC, datetime
from typing import Any, Literal

import sqlalchemy as sa
from fastapi import APIRouter, Query, Request
from pydantic import BaseModel, Field

from app.api.deps import AdminUser, StaffUser, client_ip
from app.core.errors import AppError
from app.db.session import SessionDep
from app.models import AuthSession, Discipline, User
from app.models.common import UserRole
from app.services import audit

router = APIRouter(prefix="/admin", tags=["admin"])


async def _created(session: SessionDep, user_ids: list[uuid.UUID]) -> dict[uuid.UUID, int]:
    """Сколько не удалённых курсов создал каждый пользователь."""
    if not user_ids:
        return {}
    rows = await session.execute(
        sa.select(Discipline.owner_id, sa.func.count())
        .where(Discipline.owner_id.in_(user_ids), Discipline.deleted_at.is_(None))
        .group_by(Discipline.owner_id)
    )
    return {uid: n for uid, n in rows.all() if uid is not None}


def _user_out(u: User, created: int) -> dict[str, Any]:
    return {
        "id": str(u.id),
        "email": u.email,
        "full_name": u.full_name,
        "role": u.role.value,
        "lab_access": u.lab_access,
        "can_create_courses": u.can_create_courses,
        "course_limit": u.course_limit,
        "courses_created": created,
        "banned": u.banned_at is not None,
        "created_at": u.created_at.isoformat(),
    }


@router.get("/me")
async def admin_me(session: SessionDep, user: StaffUser) -> dict[str, Any]:
    """Кто я в админке. У администратора `can_create_courses` всегда true, а лимита нет."""
    created = (await _created(session, [user.id])).get(user.id, 0)
    is_admin = user.role == UserRole.admin
    return {
        "id": str(user.id),
        "full_name": user.full_name,
        "role": user.role.value,
        "can_create_courses": True if is_admin else user.can_create_courses,
        "course_limit": None if is_admin else user.course_limit,
        "courses_created": created,
    }


@router.get("/users")
async def list_users(
    session: SessionDep,
    _: AdminUser,
    q: str | None = None,
    role: Literal["student", "teacher", "admin"] | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> list[dict[str, Any]]:
    query = sa.select(User).order_by(User.created_at.desc(), User.id).limit(limit).offset(offset)
    if q and q.strip():
        like = f"%{q.strip()}%"
        query = query.where(sa.or_(User.email.ilike(like), User.full_name.ilike(like)))
    if role:
        query = query.where(User.role == UserRole(role))
    users = list(await session.scalars(query))
    created = await _created(session, [u.id for u in users])
    return [_user_out(u, created.get(u.id, 0)) for u in users]


class UserPatch(BaseModel):
    role: Literal["student", "teacher", "admin"] | None = None
    lab_access: bool | None = None
    can_create_courses: bool | None = None
    course_limit: int | None = Field(default=None, ge=1, le=32767)  # null — без ограничений
    banned: bool | None = None


@router.patch("/users/{user_id}")
async def patch_user(
    user_id: uuid.UUID, body: UserPatch, request: Request, session: SessionDep, admin: AdminUser
) -> dict[str, Any]:
    target = await session.get(User, user_id)
    if target is None:
        raise AppError(404, "NOT_FOUND", "User not found")
    sent = body.model_fields_set
    ip = client_ip(request)
    if target.id == admin.id and ("role" in sent or body.banned):
        raise AppError(409, "SELF_CHANGE", "Cannot change own role or ban yourself")

    new_role = UserRole(body.role) if body.role else target.role
    permission_changed = False
    if body.role and new_role != target.role:
        await audit.record(
            session,
            "change_role",
            admin.id,
            "user",
            target.id,
            {"from": target.role.value, "to": new_role.value},
            ip,
        )
        target.role = new_role
        if new_role == UserRole.student and target.can_create_courses:
            target.can_create_courses = False  # у пользователя-студента разрешения не бывает
            permission_changed = True
    if body.can_create_courses is not None:
        if body.can_create_courses and new_role == UserRole.student:
            raise AppError(
                422,
                "VALIDATION_ERROR",
                "Only a teacher or an admin can create courses",
                errors=[{"field": "can_create_courses", "code": "ROLE_STUDENT"}],
            )
        if body.can_create_courses != target.can_create_courses:
            target.can_create_courses = body.can_create_courses
            permission_changed = True
    if "course_limit" in sent and body.course_limit != target.course_limit:
        target.course_limit = body.course_limit
        permission_changed = True
    if permission_changed:
        await audit.record(
            session,
            "set_course_permission",
            admin.id,
            "user",
            target.id,
            {"can_create_courses": target.can_create_courses, "course_limit": target.course_limit},
            ip,
        )
    if body.lab_access is not None and body.lab_access != target.lab_access:
        target.lab_access = body.lab_access
        await audit.record(
            session,
            "grant_lab_access",
            admin.id,
            "user",
            target.id,
            {"lab_access": body.lab_access},
            ip,
        )
    if body.banned is not None and body.banned != (target.banned_at is not None):
        target.banned_at = datetime.now(UTC) if body.banned else None
        if body.banned:  # заблокированного выкидываем из всех сессий
            await session.execute(sa.delete(AuthSession).where(AuthSession.user_id == target.id))
        await audit.record(
            session, "ban_user", admin.id, "user", target.id, {"banned": body.banned}, ip
        )
    await session.flush()
    created = (await _created(session, [target.id])).get(target.id, 0)
    return _user_out(target, created)
