"""Обложки курсов и аватары (ТЗ бэкенда, 10.1): проверка, перекодирование в WebP, хранение.

Оригинал не хранится: сервер перекодирует картинку сам, даже если браузер уже обрезал её.
"""

import asyncio
import hashlib
import io
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime

from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.files import sniff
from app.core.config import get_settings
from app.core.errors import AppError
from app.db.ids import uuid7
from app.models import File
from app.services import storage

MAX_PIXELS = 40_000_000
WEBP_QUALITY = 82
ALLOWED_MIME = {"image/png", "image/jpeg", "image/webp"}


@dataclass(frozen=True)
class ImageKind:
    aspect: tuple[int, int]
    widths: tuple[int, ...]
    max_bytes: int
    min_size: tuple[int, int]


COVER = ImageKind((16, 9), (1600, 800, 320), 10 * 1024 * 1024, (640, 360))
AVATAR = ImageKind((1, 1), (256, 64), 5 * 1024 * 1024, (128, 128))


def _invalid() -> AppError:
    return AppError(422, "IMAGE_INVALID", "Image is broken or cannot be read")


def process_image(
    data: bytes,
    aspect: tuple[int, int],
    widths: tuple[int, ...],
    max_bytes: int,
    min_size: tuple[int, int],
) -> list[tuple[int, bytes]]:
    """Список (ширина, WebP-байты), от большей ширины к меньшей. Всегда есть хотя бы одна копия."""
    if len(data) > max_bytes:
        raise AppError(413, "FILE_TOO_LARGE", f"Image is larger than {max_bytes // 1048576} MB")
    if sniff(data) not in ALLOWED_MIME:
        raise AppError(422, "FILE_TYPE_NOT_ALLOWED", "Only PNG, JPEG, WebP")
    try:
        img: Image.Image = Image.open(io.BytesIO(data))
        # размер известен из заголовка: огромную картинку не декодируем
        if img.width * img.height > MAX_PIXELS:
            raise AppError(422, "IMAGE_TOO_LARGE", "Image is larger than 40 megapixels")
        img.load()
        transposed = ImageOps.exif_transpose(img)
        img = transposed if transposed is not None else img
        if img.mode in ("RGBA", "LA", "PA") or "transparency" in img.info:
            rgba = img.convert("RGBA")
            background = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
            img = Image.alpha_composite(background, rgba).convert("RGB")
        else:
            img = img.convert("RGB")
    except AppError:
        raise
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError, Image.DecompressionBombError):
        raise _invalid() from None

    if img.width < min_size[0] or img.height < min_size[1]:
        raise AppError(422, "IMAGE_TOO_SMALL", f"Image is smaller than {min_size[0]}x{min_size[1]}")

    # обрезка по центру, если пропорция отличается больше чем на 1 %
    target = aspect[0] / aspect[1]
    if abs(img.width / img.height - target) / target > 0.01:
        if img.width / img.height > target:
            new_w = round(img.height * target)
            left = (img.width - new_w) // 2
            img = img.crop((left, 0, left + new_w, img.height))
        else:
            new_h = round(img.width / target)
            top = (img.height - new_h) // 2
            img = img.crop((0, top, img.width, top + new_h))

    # апскейла нет, но одна копия есть всегда
    sizes = sorted({w for w in widths if w <= img.width}, reverse=True) or [img.width]
    out: list[tuple[int, bytes]] = []
    for w in sizes:
        copy = (
            img
            if w == img.width
            else img.resize((w, round(w * img.height / img.width)), Image.Resampling.LANCZOS)
        )
        buf = io.BytesIO()
        copy.save(buf, "WEBP", quality=WEBP_QUALITY)
        out.append((w, buf.getvalue()))
    return out


async def save_image(
    session: AsyncSession, owner_id: uuid.UUID, data: bytes, kind: ImageKind, name: str
) -> File:
    """Обработать картинку, положить копии в хранилище и создать строку `files`."""
    copies = await asyncio.to_thread(
        process_image, data, kind.aspect, kind.widths, kind.max_bytes, kind.min_size
    )
    file_id = uuid7()
    bucket = get_settings().s3_bucket
    key = f"{datetime.now(UTC):%Y/%m}/{file_id}"
    largest = copies[0][0]
    for width, blob in copies:
        await storage.put_object(
            bucket, storage.variant_key(key, width, largest), blob, "image/webp"
        )
    row = File(
        id=file_id,
        owner_id=owner_id,
        bucket=bucket,
        object_key=key,
        filename=f"{name}.webp",
        mime_type="image/webp",
        size_bytes=len(copies[0][1]),
        sha256=hashlib.sha256(copies[0][1]).hexdigest(),
        variants=[w for w, _ in copies],
    )
    session.add(row)
    await session.flush()
    return row


async def delete_file(session: AsyncSession, file_id: uuid.UUID | None) -> None:
    """Удалить файл целиком: строку `files` и все объекты (ссылки на него уже сняты)."""
    row = await session.get(File, file_id) if file_id else None
    if row is None:
        return
    widths = row.variants or []
    largest = max(widths) if widths else 0
    keys = {row.object_key, *(storage.variant_key(row.object_key, w, largest) for w in widths)}
    await session.delete(row)
    await session.flush()
    for key in keys:
        await storage.delete_object(row.bucket, key)
