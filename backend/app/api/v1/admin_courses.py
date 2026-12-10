"""Редактор дисциплины (ТЗ бэкенда, 8): дисциплина, модули, занятия, порядок, публикация.

Администратор и преподаватель (только свои курсы, ТЗ бэкенда, раздел 5). Тексты — по языкам,
русский обязателен для публикации (ТЗ бэкенда, 7.1, п. 6).
"""

import uuid
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

import sqlalchemy as sa
from fastapi import APIRouter, Request, UploadFile
from fastapi.params import File as FileParam
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import AdminUser, StaffUser, client_ip
from app.core.errors import AppError
from app.db.ids import uuid7
from app.db.session import SessionDep
from app.models import (
    Direction,
    Discipline,
    DisciplineTranslation,
    Lab,
    LabTranslation,
    Lesson,
    LessonTranslation,
    Module,
    ModuleTranslation,
    Quiz,
    QuizTranslation,
    User,
)
from app.models.common import CourseLevel, PublishStatus, UserRole
from app.services import audit
from app.services import images as images_service
from app.services import lessons as lessons_service
from app.services import permissions as perm

router = APIRouter(prefix="/admin", tags=["admin"])

Lang = Literal["kk", "ru", "en"]
LANGS: tuple[Lang, ...] = ("kk", "ru", "en")
Texts = dict[Lang, str]


def _texts(rows: list[Any], field: str = "title") -> dict[str, str]:
    out: dict[str, str] = {loc: "" for loc in LANGS}
    for r in rows:
        out[r.locale] = getattr(r, field) or ""
    return out


async def _set_texts(
    session: AsyncSession,
    model: Any,
    key: str,
    owner: uuid.UUID,
    values: Texts,
    field: str = "title",
    **extra: Any,
) -> None:
    """Перевод на каждом языке: непустой — записать, пустой — удалить (перевода нет)."""
    for loc, value in values.items():
        row = await session.get(model, (owner, loc))
        text = value.strip()
        if text:
            if row is None:
                session.add(model(**{key: owner, "locale": loc, field: text, **extra}))
            else:
                setattr(row, field, text)
        elif row is not None:
            await session.delete(row)


async def _discipline(session: AsyncSession, discipline_id: uuid.UUID) -> Discipline:
    d = await session.get(Discipline, discipline_id)
    if d is None or d.deleted_at is not None:
        raise AppError(404, "NOT_FOUND", "Discipline not found")
    return d


async def _module(
    session: AsyncSession, module_id: uuid.UUID, user: User, action: perm.Action = "course.edit"
) -> Module:
    m = await session.get(Module, module_id)
    if m is None:
        raise AppError(404, "NOT_FOUND", "Module not found")
    await perm.authorize_course(session, user, action, m.discipline_id)
    return m


def course_status(d: Discipline) -> str:
    """Статус для списка: draft / review / returned / published / archived."""
    if d.status == PublishStatus.published:
        return "published"
    if d.status == PublishStatus.archived:
        return "archived"
    if d.review_requested_at is not None:
        return "review"
    return "returned" if d.review_comment else "draft"


async def _review_fields(session: AsyncSession, d: Discipline) -> dict[str, Any]:
    owner = await session.get(User, d.owner_id) if d.owner_id else None
    return {
        "list_status": course_status(d),
        "owner": owner.full_name if owner else None,
        "review_requested_at": d.review_requested_at.isoformat() if d.review_requested_at else None,
        "review_comment": d.review_comment,
        # публиковался ли курс хоть раз: преподаватель удаляет только такие, где null
        "published_at": d.published_at.isoformat() if d.published_at else None,
    }


async def _direction_slugs(session: AsyncSession) -> dict[uuid.UUID, str]:
    return {i: slug for i, slug in (await session.execute(sa.select(Direction.id, Direction.slug)))}


async def _publish_problems(session: AsyncSession, d: Discipline) -> list[dict[str, str]]:
    """Проверки перед публикацией и отправкой на проверку: русский текст везде, где он нужен;
    у опубликованного занятия — шаги с содержимым на русском (БД 1.5)."""
    problems: list[dict[str, str]] = []
    if d.direction_id is None:
        problems.append({"field": "direction", "code": "required"})
    if d.level is None:
        problems.append({"field": "level", "code": "required"})
    if not await session.get(DisciplineTranslation, (d.id, "ru")):
        problems.append({"field": "discipline", "code": "courseTitle"})
    for m in await session.scalars(sa.select(Module).where(Module.discipline_id == d.id)):
        if not await session.get(ModuleTranslation, (m.id, "ru")):
            problems.append({"field": f"module.{m.number}", "code": "moduleTitle"})
    for lesson in await _active_lessons(session, d.id):
        if lesson.status == PublishStatus.published and not await session.get(
            LessonTranslation, (lesson.id, "ru")
        ):
            problems.append({"field": f"lesson.{lesson.number}", "code": "lessonTitle"})
        if lesson.status == PublishStatus.published:
            problems += [
                {"field": f"lesson.{lesson.number}.{p['field']}", "code": p["code"]}
                for p in await lessons_service.publish_problems(session, lesson.id)
            ]
    return problems


async def _active_lessons(session: AsyncSession, discipline_id: uuid.UUID) -> list[Lesson]:
    return list(
        await session.scalars(
            sa.select(Lesson)
            .where(Lesson.discipline_id == discipline_id, Lesson.deleted_at.is_(None))
            .order_by(Lesson.number)
        )
    )


# ---------- чтение ----------


@router.get("/disciplines")
async def list_disciplines(
    session: SessionDep, user: StaffUser, status: str | None = None
) -> list[dict[str, Any]]:
    """Курсы для списка админки. Преподаватель видит только свои; `?status=` — один из
    draft / review / returned / published / archived (вычисляемый статус `list_status`)."""
    query = sa.select(Discipline).where(Discipline.deleted_at.is_(None)).order_by(Discipline.code)
    if user.role != UserRole.admin:
        query = query.where(Discipline.owner_id == user.id)
    ds = [d for d in await session.scalars(query) if status is None or course_status(d) == status]
    out = []
    slugs = await _direction_slugs(session)
    for d in ds:
        titles = _texts(
            list(
                await session.scalars(
                    sa.select(DisciplineTranslation).where(
                        DisciplineTranslation.discipline_id == d.id
                    )
                )
            )
        )
        modules = await session.scalar(
            sa.select(sa.func.count()).select_from(Module).where(Module.discipline_id == d.id)
        )
        lessons = len(await _active_lessons(session, d.id))
        labs = await session.scalar(
            sa.select(sa.func.count()).select_from(Lab).where(Lab.discipline_id == d.id)
        )
        out.append(
            {
                "id": str(d.id),
                "code": d.code,
                "slug": d.slug,
                "status": d.status.value,
                "level": d.level.value if d.level else None,
                "direction": slugs.get(d.direction_id) if d.direction_id else None,
                "titles": titles,
                "modules": modules,
                "lessons": lessons,
                "labs": labs,
                **await _review_fields(session, d),
            }
        )
    return out


@router.get("/disciplines/{discipline_id}")
async def get_discipline(
    discipline_id: uuid.UUID, session: SessionDep, user: StaffUser
) -> dict[str, Any]:
    d = await perm.authorize_course(session, user, "course.read", discipline_id)
    dtr = list(
        await session.scalars(
            sa.select(DisciplineTranslation).where(DisciplineTranslation.discipline_id == d.id)
        )
    )
    modules = list(
        await session.scalars(
            sa.select(Module).where(Module.discipline_id == d.id).order_by(Module.number)
        )
    )
    lessons = await _active_lessons(session, d.id)
    labs = list(
        await session.scalars(sa.select(Lab).where(Lab.discipline_id == d.id).order_by(Lab.number))
    )

    async def texts(model: Any, key: str, owner: uuid.UUID) -> dict[str, str]:
        return _texts(
            list(await session.scalars(sa.select(model).where(getattr(model, key) == owner)))
        )

    return {
        "id": str(d.id),
        "code": d.code,
        "slug": d.slug,
        "status": d.status.value,
        "sequential": d.sequential,
        "level": d.level.value if d.level else None,
        "direction": (await _direction_slugs(session)).get(d.direction_id)
        if d.direction_id
        else None,
        **await _review_fields(session, d),
        "cover_url": f"/api/v1/files/{d.cover_file_id}" if d.cover_file_id else None,
        "titles": _texts(dtr),
        "summaries": _texts(dtr, "summary"),
        "modules": [
            {
                "id": str(m.id),
                "number": m.number,
                "is_preview": m.is_preview,
                "titles": await texts(ModuleTranslation, "module_id", m.id),
                "tasks": [
                    {"id": str(q.id), "titles": await texts(QuizTranslation, "quiz_id", q.id)}
                    for q in await session.scalars(
                        sa.select(Quiz).where(Quiz.module_id == m.id).order_by(Quiz.position)
                    )
                ],
            }
            for m in modules
        ],
        "lessons": [
            {
                "id": str(lesson.id),
                "module_id": str(lesson.module_id),
                "number": lesson.number,
                "slug": lesson.slug,
                "status": lesson.status.value,
                "titles": await texts(LessonTranslation, "lesson_id", lesson.id),
            }
            for lesson in lessons
        ],
        "labs": [
            {
                "id": str(lab.id),
                "number": lab.number,
                "titles": await texts(LabTranslation, "lab_id", lab.id),
            }
            for lab in labs
        ],
    }


# ---------- дисциплина ----------


class DisciplineIn(BaseModel):
    code: str = Field(min_length=1, max_length=20)
    slug: str = Field(pattern=r"^[a-z0-9-]{1,60}$")
    title_ru: str = Field(min_length=1, max_length=300)


@router.post("/disciplines", status_code=201)
async def create_discipline(
    body: DisciplineIn, request: Request, session: SessionDep, admin: StaffUser
) -> dict[str, str]:
    if not perm.can_create_course(admin):
        raise AppError(403, "FORBIDDEN", "Not enough rights")
    if admin.role != UserRole.admin:
        # блокировка строки пользователя: параллельные запросы не обойдут лимит
        row = (
            await session.execute(
                sa.select(User)
                .where(User.id == admin.id)
                .with_for_update()
                .execution_options(populate_existing=True)
            )
        ).scalar_one()
        created = await session.scalar(
            sa.select(sa.func.count())
            .select_from(Discipline)
            .where(Discipline.owner_id == admin.id, Discipline.deleted_at.is_(None))
        )
        if row.course_limit is not None and (created or 0) >= row.course_limit:
            raise AppError(
                403,
                "COURSE_LIMIT",
                "Course limit reached",
                errors=[{"created": created or 0, "limit": row.course_limit}],
            )
    if await session.scalar(
        sa.select(Discipline.id).where(
            sa.or_(Discipline.code == body.code, Discipline.slug == body.slug)
        )
    ):
        raise AppError(409, "DISCIPLINE_EXISTS", "Code or slug already used")
    d = Discipline(
        id=uuid7(),
        code=body.code,
        slug=body.slug,
        status=PublishStatus.draft,
        owner_id=admin.id,
    )
    session.add(d)
    await session.flush()
    session.add(DisciplineTranslation(discipline_id=d.id, locale="ru", title=body.title_ru.strip()))
    m = Module(id=uuid7(), discipline_id=d.id, number=1, is_preview=True)
    session.add(m)
    await session.flush()
    session.add(ModuleTranslation(module_id=m.id, locale="ru", title="Модуль 1"))
    await audit.record(
        session,
        "create_discipline",
        admin.id,
        "discipline",
        d.id,
        {"code": d.code},
        client_ip(request),
    )
    return {"id": str(d.id)}


class DisciplinePatch(BaseModel):
    code: str | None = Field(default=None, min_length=1, max_length=20)
    slug: str | None = Field(default=None, pattern=r"^[a-z0-9-]{1,60}$")
    sequential: bool | None = None
    level: CourseLevel | None = None  # null снимает уровень
    direction: str | None = None  # slug направления; null снимает направление
    titles: Texts | None = None
    summaries: Texts | None = None


@router.patch("/disciplines/{discipline_id}")
async def patch_discipline(
    discipline_id: uuid.UUID,
    body: DisciplinePatch,
    request: Request,
    session: SessionDep,
    admin: StaffUser,
) -> dict[str, bool]:
    d = await perm.authorize_course(session, admin, "course.edit", discipline_id)
    for field in ("code", "slug"):
        value = getattr(body, field)
        if value is not None and value != getattr(d, field):
            if await session.scalar(
                sa.select(Discipline.id).where(
                    getattr(Discipline, field) == value, Discipline.id != d.id
                )
            ):
                raise AppError(409, "DISCIPLINE_EXISTS", f"{field} already used")
            setattr(d, field, value)
    if body.sequential is not None:
        d.sequential = body.sequential
    if "level" in body.model_fields_set:
        d.level = body.level
    if "direction" in body.model_fields_set:
        if body.direction is None:
            d.direction_id = None
        else:
            direction_id = await session.scalar(
                sa.select(Direction.id).where(Direction.slug == body.direction)
            )
            if direction_id is None:
                raise AppError(
                    422,
                    "VALIDATION_ERROR",
                    "Unknown direction",
                    errors=[{"field": "direction", "code": "unknown"}],
                )
            d.direction_id = direction_id
    if body.titles is not None or body.summaries is not None:
        current = {
            r.locale: r
            for r in await session.scalars(
                sa.select(DisciplineTranslation).where(DisciplineTranslation.discipline_id == d.id)
            )
        }
        titles = body.titles or {
            loc: (current[loc].title if loc in current else "") for loc in LANGS
        }
        summaries = body.summaries or {
            loc: (current[loc].summary or "" if loc in current else "") for loc in LANGS
        }
        if not titles.get("ru", "").strip():
            raise AppError(
                422,
                "VALIDATION_ERROR",
                "Russian title is required",
                errors=[{"field": "titles.ru", "code": "required"}],
            )
        for loc in LANGS:
            title, summary = titles.get(loc, "").strip(), summaries.get(loc, "").strip()
            row = current.get(loc)
            if title:
                if row is None:
                    session.add(
                        DisciplineTranslation(
                            discipline_id=d.id, locale=loc, title=title, summary=summary or None
                        )
                    )
                else:
                    row.title, row.summary = title, summary or None
            elif row is not None:
                await session.delete(row)
    await audit.record(
        session,
        "edit_discipline",
        admin.id,
        "discipline",
        d.id,
        {"fields": sorted(body.model_dump(exclude_unset=True))},
        client_ip(request),
    )
    return {"ok": True}


@router.put("/disciplines/{discipline_id}/cover")
async def put_cover(
    discipline_id: uuid.UUID,
    file: Annotated[UploadFile, FileParam()],
    request: Request,
    session: SessionDep,
    user: StaffUser,
) -> dict[str, str]:
    """Обложка курса 16:9 (ТЗ бэкенда, 10.1). Старая обложка удаляется."""
    d = await perm.authorize_course(session, user, "course.edit", discipline_id)
    data = await file.read(images_service.COVER.max_bytes + 1)
    new = await images_service.save_image(session, user.id, data, images_service.COVER, "cover")
    old_id, d.cover_file_id = d.cover_file_id, new.id
    await session.flush()
    await images_service.delete_file(session, old_id)
    await audit.record(
        session,
        "edit_discipline",
        user.id,
        "discipline",
        d.id,
        {"fields": ["cover"]},
        client_ip(request),
    )
    return {"cover_url": f"/api/v1/files/{new.id}"}


@router.delete("/disciplines/{discipline_id}/cover", status_code=204)
async def delete_cover(
    discipline_id: uuid.UUID, request: Request, session: SessionDep, user: StaffUser
) -> None:
    d = await perm.authorize_course(session, user, "course.edit", discipline_id)
    old_id, d.cover_file_id = d.cover_file_id, None
    await session.flush()
    await images_service.delete_file(session, old_id)
    await audit.record(
        session,
        "edit_discipline",
        user.id,
        "discipline",
        d.id,
        {"fields": ["cover"]},
        client_ip(request),
    )


@router.post("/disciplines/{discipline_id}/publish")
async def publish(
    discipline_id: uuid.UUID, request: Request, session: SessionDep, admin: AdminUser
) -> dict[str, str]:
    """Публикация (только администратор): проверки — `_publish_problems`; сбрасывает проверку."""
    d = await _discipline(session, discipline_id)
    problems = await _publish_problems(session, d)
    if problems:
        raise AppError(422, "PUBLISH_MISSING_RU", "Russian texts are missing", errors=problems)
    d.status = PublishStatus.published
    d.published_at = d.published_at or datetime.now(UTC)
    d.review_requested_at = None
    d.review_comment = None
    await audit.record(
        session, "publish_discipline", admin.id, "discipline", d.id, {}, client_ip(request)
    )
    return {"status": d.status.value}


@router.post("/disciplines/{discipline_id}/submit-review")
async def submit_review(
    discipline_id: uuid.UUID, request: Request, session: SessionDep, user: StaffUser
) -> dict[str, str]:
    """Преподаватель отправляет свой курс на проверку; проверки те же, что при публикации."""
    d = await perm.authorize_course(session, user, "course.submit_review", discipline_id)
    problems = await _publish_problems(session, d)
    if problems:
        raise AppError(422, "PUBLISH_MISSING_RU", "Russian texts are missing", errors=problems)
    d.review_requested_at = datetime.now(UTC)
    d.review_comment = None
    await audit.record(
        session, "submit_review", user.id, "discipline", d.id, {}, client_ip(request)
    )
    return {"status": "review"}


class ReturnIn(BaseModel):
    comment: str = Field(min_length=1, max_length=5000)


@router.post("/disciplines/{discipline_id}/return")
async def return_course(
    discipline_id: uuid.UUID,
    body: ReturnIn,
    request: Request,
    session: SessionDep,
    admin: AdminUser,
) -> dict[str, str]:
    """Администратор возвращает курс на доработку с обязательным комментарием."""
    d = await _discipline(session, discipline_id)
    comment = body.comment.strip()
    if not comment:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "Comment is required",
            errors=[{"field": "comment", "code": "required"}],
        )
    if d.review_requested_at is None:
        raise AppError(409, "NOT_ON_REVIEW", "Course is not on review")
    d.review_requested_at = None
    d.review_comment = comment
    await audit.record(
        session, "return_course", admin.id, "discipline", d.id, {}, client_ip(request)
    )
    return {"status": "returned"}


@router.delete("/disciplines/{discipline_id}", status_code=204)
async def delete_discipline(
    discipline_id: uuid.UUID, request: Request, session: SessionDep, user: StaffUser
) -> None:
    """Мягкое удаление курса. Преподаватель — только свой и ни разу не публиковавшийся.
    Код и slug освобождаются; число курсов преподавателя для лимита уменьшается."""
    d = await perm.authorize_course(session, user, "course.delete", discipline_id)
    suffix = f"--deleted-{uuid.uuid4().hex[:6]}"
    d.deleted_at = datetime.now(UTC)
    d.code = f"{d.code}{suffix}"
    d.slug = f"{d.slug}{suffix}"
    d.status = PublishStatus.archived
    d.review_requested_at = None
    await audit.record(
        session, "delete_discipline", user.id, "discipline", d.id, {}, client_ip(request)
    )


@router.post("/disciplines/{discipline_id}/unpublish")
async def unpublish(
    discipline_id: uuid.UUID, request: Request, session: SessionDep, admin: AdminUser
) -> dict[str, str]:
    d = await _discipline(session, discipline_id)
    d.status = PublishStatus.draft
    await audit.record(
        session, "unpublish_discipline", admin.id, "discipline", d.id, {}, client_ip(request)
    )
    return {"status": d.status.value}


# ---------- модули ----------


class TitlesIn(BaseModel):
    titles: Texts


@router.post("/disciplines/{discipline_id}/modules", status_code=201)
async def create_module(
    discipline_id: uuid.UUID,
    body: TitlesIn,
    request: Request,
    session: SessionDep,
    admin: StaffUser,
) -> dict[str, str]:
    d = await perm.authorize_course(session, admin, "course.edit", discipline_id)
    if not body.titles.get("ru", "").strip():
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "Russian title is required",
            errors=[{"field": "titles.ru", "code": "required"}],
        )
    last = (
        await session.scalar(
            sa.select(sa.func.max(Module.number)).where(Module.discipline_id == d.id)
        )
        or 0
    )
    m = Module(id=uuid7(), discipline_id=d.id, number=last + 1)
    session.add(m)
    await session.flush()
    await _set_texts(session, ModuleTranslation, "module_id", m.id, body.titles)
    await audit.record(
        session,
        "edit_discipline",
        admin.id,
        "module",
        m.id,
        {"action": "create"},
        client_ip(request),
    )
    return {"id": str(m.id)}


class ModulePatch(BaseModel):
    titles: Texts | None = None
    is_preview: bool | None = None  # открыт для ознакомления


@router.patch("/modules/{module_id}")
async def patch_module(
    module_id: uuid.UUID, body: ModulePatch, request: Request, session: SessionDep, admin: StaffUser
) -> dict[str, bool]:
    m = await _module(session, module_id, admin)
    if body.titles is not None:
        if not body.titles.get("ru", "").strip():
            raise AppError(
                422,
                "VALIDATION_ERROR",
                "Russian title is required",
                errors=[{"field": "titles.ru", "code": "required"}],
            )
        await _set_texts(session, ModuleTranslation, "module_id", m.id, body.titles)
    if body.is_preview is not None:
        m.is_preview = body.is_preview
    await audit.record(
        session,
        "edit_discipline",
        admin.id,
        "module",
        m.id,
        {"fields": sorted(body.model_dump(exclude_unset=True))},
        client_ip(request),
    )
    return {"ok": True}


@router.delete("/modules/{module_id}", status_code=204)
async def delete_module(
    module_id: uuid.UUID, request: Request, session: SessionDep, admin: StaffUser
) -> None:
    """Удалить модуль и его занятия (занятия — мягко, прогресс пользователей сохраняется)."""
    m = await _module(session, module_id, admin)
    others = list(
        await session.scalars(
            sa.select(Module)
            .where(Module.discipline_id == m.discipline_id, Module.id != m.id)
            .order_by(Module.number)
        )
    )
    if not others:
        raise AppError(409, "LAST_MODULE", "A discipline needs at least one module")
    for lesson in list(
        await session.scalars(
            sa.select(Lesson).where(Lesson.module_id == m.id, Lesson.deleted_at.is_(None))
        )
    ):
        await _soft_delete_lesson(session, lesson)
    # мягко удалённые занятия остаются в истории: переносим их в первый модуль курса
    await session.execute(
        sa.update(Lesson).where(Lesson.module_id == m.id).values(module_id=others[0].id)
    )
    await session.delete(m)
    await session.flush()
    await _renumber(session, m.discipline_id, [(mod.id, None) for mod in others])
    await audit.record(
        session,
        "edit_discipline",
        admin.id,
        "module",
        m.id,
        {"action": "delete"},
        client_ip(request),
    )


# ---------- занятия ----------


class LessonCreate(BaseModel):
    title_ru: str = Field(min_length=1, max_length=300)


@router.post("/modules/{module_id}/lessons", status_code=201)
async def create_lesson(
    module_id: uuid.UUID,
    body: LessonCreate,
    request: Request,
    session: SessionDep,
    admin: StaffUser,
) -> dict[str, str]:
    m = await _module(session, module_id, admin)
    lessons = await _active_lessons(session, m.discipline_id)
    slug = f"lesson-{uuid.uuid4().hex[:6]}"
    lesson = Lesson(
        id=uuid7(),
        module_id=m.id,
        discipline_id=m.discipline_id,
        number=len(lessons) + 1,
        slug=slug,
        duration_min=30,
        status=PublishStatus.draft,
    )
    session.add(lesson)
    await session.flush()
    session.add(LessonTranslation(lesson_id=lesson.id, locale="ru", title=body.title_ru.strip()))
    await session.flush()
    # новое занятие — в конец своего модуля: пересчёт номеров по порядку модулей
    await _renumber(session, m.discipline_id, None)
    await audit.record(
        session,
        "edit_lesson",
        admin.id,
        "lesson",
        lesson.id,
        {"action": "create"},
        client_ip(request),
    )
    return {"id": str(lesson.id)}


async def _soft_delete_lesson(session: AsyncSession, lesson: Lesson) -> None:
    """Мягкое удаление освобождает номер и slug для новых занятий."""
    lowest = (
        await session.scalar(
            sa.select(sa.func.min(Lesson.number)).where(
                Lesson.discipline_id == lesson.discipline_id
            )
        )
        or 0
    )
    lesson.deleted_at = datetime.now(UTC)
    lesson.number = min(lowest, 0) - 1
    lesson.slug = f"{lesson.slug}--deleted-{uuid.uuid4().hex[:6]}"
    lesson.status = PublishStatus.archived
    await session.flush()


@router.delete("/lessons/{lesson_id}", status_code=204)
async def delete_lesson(
    lesson_id: uuid.UUID, request: Request, session: SessionDep, admin: StaffUser
) -> None:
    lesson = await session.get(Lesson, lesson_id)
    if lesson is None or lesson.deleted_at is not None:
        raise AppError(404, "NOT_FOUND", "Lesson not found")
    await perm.authorize_course(session, admin, "course.edit", lesson.discipline_id)
    await _soft_delete_lesson(session, lesson)
    await _renumber(session, lesson.discipline_id, None)
    await audit.record(
        session,
        "edit_lesson",
        admin.id,
        "lesson",
        lesson.id,
        {"action": "delete"},
        client_ip(request),
    )


class StatusIn(BaseModel):
    status: Literal["draft", "published"]


@router.put("/lessons/{lesson_id}/status")
async def set_lesson_status(
    lesson_id: uuid.UUID, body: StatusIn, request: Request, session: SessionDep, admin: StaffUser
) -> dict[str, str]:
    lesson = await session.get(Lesson, lesson_id)
    if lesson is None or lesson.deleted_at is not None:
        raise AppError(404, "NOT_FOUND", "Lesson not found")
    await perm.authorize_course(session, admin, "course.edit", lesson.discipline_id)
    if body.status == "published" and not await session.get(LessonTranslation, (lesson.id, "ru")):
        raise AppError(
            422,
            "PUBLISH_MISSING_RU",
            "Russian title is required",
            errors=[{"field": "titles.ru", "code": "required"}],
        )
    if body.status == "published":
        problems = await lessons_service.publish_problems(session, lesson.id)
        if problems:
            raise AppError(422, "LESSON_NOT_READY", "Lesson steps are not ready", errors=problems)
    lesson.status = PublishStatus(body.status)
    await audit.record(
        session,
        "edit_lesson",
        admin.id,
        "lesson",
        lesson.id,
        {"status": body.status},
        client_ip(request),
    )
    return {"status": lesson.status.value}


# ---------- порядок ----------


class ReorderModule(BaseModel):
    id: uuid.UUID
    lessons: list[uuid.UUID]


class ReorderIn(BaseModel):
    modules: list[ReorderModule]


async def _renumber(
    session: AsyncSession,
    discipline_id: uuid.UUID,
    order: list[tuple[uuid.UUID, list[uuid.UUID] | None]] | None,
) -> None:
    """Сквозные номера модулей и занятий по заданному порядку (или по текущему).

    Ограничения уникальности номеров не отложенные, поэтому сначала временные номера.
    """
    modules = list(
        await session.scalars(
            sa.select(Module).where(Module.discipline_id == discipline_id).order_by(Module.number)
        )
    )
    lessons = await _active_lessons(session, discipline_id)
    by_module: dict[uuid.UUID, list[Lesson]] = {m.id: [] for m in modules}
    for lesson in lessons:
        by_module.setdefault(lesson.module_id, []).append(lesson)
    module_order = [mid for mid, _ in order] if order else [m.id for m in modules]
    if order:
        lesson_by_id = {lesson.id: lesson for lesson in lessons}
        for mid, ids in order:
            if ids is not None:
                by_module[mid] = [lesson_by_id[i] for i in ids]
                for lesson in by_module[mid]:
                    lesson.module_id = mid
    for m in modules:
        m.number += 10000
    for lesson in lessons:
        lesson.number += 10000
    await session.flush()
    module_by_id = {m.id: m for m in modules}
    n = 0
    for i, mid in enumerate(module_order, start=1):
        module_by_id[mid].number = i
        for lesson in by_module.get(mid, []):
            n += 1
            lesson.number = n
    await session.flush()


@router.post("/disciplines/{discipline_id}/reorder")
async def reorder(
    discipline_id: uuid.UUID,
    body: ReorderIn,
    request: Request,
    session: SessionDep,
    admin: StaffUser,
) -> dict[str, bool]:
    """Порядок после перетаскивания: модули со своими занятиями, каждое занятие ровно по разу."""
    d = await perm.authorize_course(session, admin, "course.edit", discipline_id)
    module_ids = {
        m.id for m in await session.scalars(sa.select(Module).where(Module.discipline_id == d.id))
    }
    lesson_ids = {lesson.id for lesson in await _active_lessons(session, d.id)}
    sent_modules = [m.id for m in body.modules]
    sent_lessons = [lid for m in body.modules for lid in m.lessons]
    if (
        set(sent_modules) != module_ids
        or len(sent_modules) != len(module_ids)
        or sorted(map(str, sent_lessons)) != sorted(map(str, lesson_ids))
    ):
        raise AppError(
            422, "REORDER_MISMATCH", "Order must list every module and lesson exactly once"
        )
    await _renumber(session, d.id, [(m.id, m.lessons) for m in body.modules])
    await audit.record(
        session,
        "edit_discipline",
        admin.id,
        "discipline",
        d.id,
        {"action": "reorder"},
        client_ip(request),
    )
    return {"ok": True}
