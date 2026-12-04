"""Файлы (ТЗ бэкенда, 10): загрузка в S3-хранилище и выдача.

Отступление от ТЗ: файл загружается через API (multipart), а не по подписанной ссылке PUT
прямо в хранилище, и отдаётся тоже через API. Так браузеру не нужен доступ к хранилищу
и настройка CORS у SeaweedFS; права проверяются при каждой выдаче.
"""

import hashlib
import uuid
from datetime import UTC, datetime
from typing import Annotated, Any
from urllib.parse import quote

import sqlalchemy as sa
from fastapi import APIRouter, Response, UploadFile
from fastapi.params import File as FileParam

from app.api.deps import AdminUser, OptionalUser
from app.core.config import get_settings
from app.core.errors import AppError
from app.db.ids import uuid7
from app.db.session import SessionDep
from app.models import Discipline, File, LessonBlock, LibraryItem
from app.models.common import UserRole
from app.services import storage

router = APIRouter(tags=["files"])

MAX_BYTES = 20 * 1024 * 1024  # отчёт и результаты устройства — 20 МБ (ТЗ бэкенда, 10)


def sniff(data: bytes) -> str | None:
    """Тип по содержимому, а не по расширению: PDF, PNG, JPEG, WebP, CSV, JSON."""
    if data.startswith(b"%PDF-"):
        return "application/pdf"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    try:
        text = data[:4096].decode("utf-8")
    except UnicodeDecodeError:
        return None
    if "\x00" in text:
        return None
    stripped = text.lstrip("﻿ \t\r\n")
    if stripped.startswith(("{", "[")):
        return "application/json"
    return "text/csv" if "," in text or ";" in text else None


def _safe_name(name: str) -> str:
    keep = "".join(ch for ch in name if ch.isalnum() or ch in "._- ").strip()
    return keep[:120] or "file"


@router.post("/files", status_code=201)
async def upload(
    file: Annotated[UploadFile, FileParam()], session: SessionDep, admin: AdminUser
) -> dict[str, Any]:
    """Загрузить файл (рисунок занятия, PDF литературы). В первой версии — администратор."""
    data = await file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise AppError(413, "FILE_TOO_LARGE", "File is larger than 20 MB")
    if not data:
        raise AppError(422, "FILE_EMPTY", "File is empty")
    mime = sniff(data)
    if mime is None:
        raise AppError(422, "FILE_TYPE_NOT_ALLOWED", "Only PDF, PNG, JPEG, WebP, CSV, JSON")
    file_id = uuid7()
    bucket = get_settings().s3_bucket
    key = f"{datetime.now(UTC):%Y/%m}/{file_id}"
    await storage.put_object(bucket, key, data, mime)
    row = File(
        id=file_id,
        owner_id=admin.id,
        bucket=bucket,
        object_key=key,
        filename=_safe_name(file.filename or "file"),
        mime_type=mime,
        size_bytes=len(data),
        sha256=hashlib.sha256(data).hexdigest(),
    )
    session.add(row)
    await session.flush()
    return {
        "id": str(file_id),
        "url": f"/api/v1/files/{file_id}",
        "filename": row.filename,
        "mime_type": mime,
        "size_bytes": len(data),
    }


async def _is_public(session: SessionDep, file_id: uuid.UUID) -> bool:
    """Рисунки занятий, файлы литературы и PDF дисциплин видны всем, как и сами страницы."""
    for stmt in (
        sa.select(LessonBlock.id).where(LessonBlock.file_id == file_id).limit(1),
        sa.select(LibraryItem.id).where(LibraryItem.file_id == file_id).limit(1),
        sa.select(Discipline.id).where(Discipline.pdf_file_id == file_id).limit(1),
    ):
        if await session.scalar(stmt):
            return True
    return False


@router.get("/files/{file_id}")
async def download(file_id: uuid.UUID, session: SessionDep, user: OptionalUser) -> Response:
    row = await session.get(File, file_id)
    allowed = row is not None and (
        await _is_public(session, file_id)
        or (user is not None and (user.role == UserRole.admin or user.id == row.owner_id))
    )
    # чужой или несуществующий файл — одинаково 404 (ТЗ бэкенда, 5)
    if row is None or not allowed:
        raise AppError(404, "NOT_FOUND", "File not found")
    data = await storage.get_object(row.bucket, row.object_key)
    inline = row.mime_type.startswith("image/") or row.mime_type == "application/pdf"
    return Response(
        content=data,
        media_type=row.mime_type,
        headers={
            # имя может быть кириллицей — только в форме RFC 5987
            "Content-Disposition": f"{'inline' if inline else 'attachment'}; "
            f"filename*=UTF-8''{quote(row.filename)}",
            "Cache-Control": "private, max-age=3600",
            "Content-Security-Policy": "default-src 'none'; sandbox",
            "X-Content-Type-Options": "nosniff",
        },
    )
