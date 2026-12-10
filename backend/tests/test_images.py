"""Обложки и аватары (ТЗ бэкенда, 10.1): обработка Pillow, эндпоинты, выдача с копиями и кэшем."""

import io
import uuid
from typing import Any

import pytest
from conftest import API, Client
from PIL import Image

from app.core.errors import AppError
from app.models import File, User
from app.models.common import UserRole
from app.services import images


def make_image(
    size: tuple[int, int], fmt: str = "PNG", color: Any = (200, 30, 30), **save: Any
) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, fmt, **save)
    return buf.getvalue()


def process(data: bytes, kind: images.ImageKind = images.COVER) -> list[tuple[int, bytes]]:
    return images.process_image(data, kind.aspect, kind.widths, kind.max_bytes, kind.min_size)


def decode(blob: bytes) -> Image.Image:
    img = Image.open(io.BytesIO(blob))
    img.load()
    return img


def code_of(exc: pytest.ExceptionInfo[AppError]) -> tuple[int, str]:
    return exc.value.status, exc.value.code


# ---------- обработка ----------


def test_process_makes_webp_copies_without_upscale() -> None:
    copies = process(make_image((2000, 1125), "JPEG"))
    assert [w for w, _ in copies] == [1600, 800, 320]
    for w, blob in copies:
        img = decode(blob)
        assert img.format == "WEBP" and img.width == w and abs(img.height - w * 9 / 16) <= 1
    # исходник 700 px: копий шире него нет (ни 800, ни 1600), остаётся 320
    assert [w for w, _ in process(make_image((700, 394)))] == [320]


def test_process_always_has_one_copy() -> None:
    # аватар 200 px: 256 не делается, 64 делается
    assert [w for w, _ in process(make_image((200, 200)), images.AVATAR)] == [64]
    # все ширины больше исходника: одна копия в размер исходника
    copies = images.process_image(make_image((60, 60)), (1, 1), (256, 128), 5 << 20, (32, 32))
    assert [w for w, _ in copies] == [60]


def test_process_crops_to_aspect() -> None:
    copies = process(make_image((1600, 1600)))
    img = decode(copies[0][1])
    assert (img.width, img.height) == (1600, 900)
    # пропорция в пределах 1 % не обрезается
    copies = process(make_image((1600, 902)))
    assert decode(copies[0][1]).height in (901, 902)


def test_process_crop_is_centered() -> None:
    src = Image.new("RGB", (900, 900), (0, 0, 255))
    src.paste((255, 0, 0), (0, 0, 900, 100))  # красная полоса сверху, будет обрезана
    buf = io.BytesIO()
    src.save(buf, "PNG")
    blob = images.process_image(buf.getvalue(), (16, 9), (900,), 10 << 20, (640, 360))[0][1]
    pixel = decode(blob).getpixel((10, 2))
    assert isinstance(pixel, tuple) and pixel[2] > 200  # синий, красная полоса срезана


def test_process_applies_exif_orientation() -> None:
    src = Image.new("RGB", (640, 1138), (0, 128, 0))
    exif = Image.Exif()
    exif[0x0112] = 6  # повернуть на 90 градусов: ширина и высота меняются местами
    buf = io.BytesIO()
    src.save(buf, "JPEG", exif=exif)
    copies = images.process_image(buf.getvalue(), (1138, 640), (1138,), 10 << 20, (128, 128))
    assert decode(copies[0][1]).width == 1138


def test_process_strips_exif() -> None:
    exif = Image.Exif()
    exif[0x010F] = "Camera"
    buf = io.BytesIO()
    Image.new("RGB", (1600, 900)).save(buf, "JPEG", exif=exif)
    out = decode(process(buf.getvalue())[0][1])
    assert not out.getexif()


def test_process_errors() -> None:
    with pytest.raises(AppError) as e:
        process(make_image((300, 169)))
    assert code_of(e) == (422, "IMAGE_TOO_SMALL")
    with pytest.raises(AppError) as e:
        process(b"just some text, not an image")
    assert code_of(e) == (422, "FILE_TYPE_NOT_ALLOWED")
    with pytest.raises(AppError) as e:
        process(b"%PDF-1.4 ...")
    assert code_of(e) == (422, "FILE_TYPE_NOT_ALLOWED")
    with pytest.raises(AppError) as e:
        process(b"\x89PNG\r\n\x1a\n" + b"broken")
    assert code_of(e) == (422, "IMAGE_INVALID")
    with pytest.raises(AppError) as e:
        images.process_image(make_image((640, 360)), (16, 9), (320,), 100, (640, 360))
    assert code_of(e) == (413, "FILE_TOO_LARGE")


def test_process_rejects_over_40_megapixels() -> None:
    buf = io.BytesIO()
    Image.new("1", (8000, 5001)).save(buf, "PNG")  # 40,008,000 px, но файл маленький
    with pytest.raises(AppError) as e:
        process(buf.getvalue())
    assert code_of(e) == (422, "IMAGE_TOO_LARGE")


# ---------- аватар ----------


def upload(data: bytes, name: str = "a.png") -> dict[str, Any]:
    return {"files": {"file": (name, data, "application/octet-stream")}}


async def test_avatar_upload_replace_delete(client: Client) -> None:
    user = await client.user()
    client.act_as(user)
    h = client.http
    assert (await h.get(f"{API}/me")).json()["avatar_url"] is None

    r = await h.put(f"{API}/me/avatar", **upload(make_image((512, 512))))
    assert r.status_code == 200, r.text
    first = r.json()["avatar_url"]
    assert first.startswith("/api/v1/files/")
    assert (await h.get(f"{API}/me")).json()["avatar_url"] == first
    first_id = uuid.UUID(first.rsplit("/", 1)[1])
    row = await client.session.get(File, first_id)
    assert row is not None and row.variants == [256, 64] and row.mime_type == "image/webp"
    assert len(client.objects) == 2

    r = await h.put(f"{API}/me/avatar", **upload(make_image((300, 300), "JPEG")))
    second = r.json()["avatar_url"]
    assert second != first
    assert await client.session.get(File, first_id) is None
    assert len(client.objects) == 2  # старые объекты удалены

    assert (await h.delete(f"{API}/me/avatar")).status_code == 204
    assert (await h.get(f"{API}/me")).json()["avatar_url"] is None
    assert client.objects == {}


async def test_avatar_falls_back_to_provider_image(client: Client) -> None:
    user = await client.user()
    user.image_url = "https://example.com/p.png"
    await client.session.flush()
    client.act_as(user)
    assert (await client.http.get(f"{API}/me")).json()["avatar_url"] == "https://example.com/p.png"


async def test_avatar_errors(client: Client) -> None:
    client.act_as(await client.user())
    h = client.http
    r = await h.put(f"{API}/me/avatar", **upload(make_image((64, 64))))
    assert r.status_code == 422 and r.json()["code"] == "IMAGE_TOO_SMALL"
    r = await h.put(f"{API}/me/avatar", **upload(b"hello"))
    assert r.status_code == 422 and r.json()["code"] == "FILE_TYPE_NOT_ALLOWED"
    r = await h.put(f"{API}/me/avatar", **upload(b"x" * (5 * 1024 * 1024 + 1)))
    assert r.status_code == 413 and r.json()["code"] == "FILE_TOO_LARGE"


async def test_avatar_requires_login(client: Client) -> None:
    client.state.clear()
    h = client.http
    assert (await h.put(f"{API}/me/avatar", **upload(make_image((256, 256))))).status_code == 401
    assert (await h.delete(f"{API}/me/avatar")).status_code == 401


async def test_avatar_rate_limit(client: Client) -> None:
    client.act_as(await client.user())
    h = client.http
    codes = [
        (await h.put(f"{API}/me/avatar", **upload(make_image((128, 128))))).status_code
        for _ in range(11)
    ]
    assert codes[:10] == [200] * 10 and codes[10] == 429


# ---------- обложка ----------


async def _course(c: Client, *, publish: bool = False) -> str:
    h = c.http
    code = f"C{uuid.uuid4().hex[:5]}"
    r = await h.post(
        f"{API}/admin/disciplines", json={"code": code, "slug": code.lower(), "title_ru": "Курс"}
    )
    cid = str(r.json()["id"])
    if publish:
        course = (await h.get(f"{API}/admin/disciplines/{cid}")).json()
        mid = course["modules"][0]["id"]
        lid = (await h.post(f"{API}/admin/modules/{mid}/lessons", json={"title_ru": "У"})).json()[
            "id"
        ]
        r = await h.put(
            f"{API}/admin/lessons/{lid}/steps",
            json={"steps": [{"kind": "theory", "titles": {"ru": "Н"}}]},
        )
        step = r.json()["steps"][0]["id"]
        await h.put(
            f"{API}/admin/steps/{step}/blocks?locale=ru",
            json={"blocks": [{"type": "paragraph", "text": "Текст"}]},
        )
        await h.put(f"{API}/admin/lessons/{lid}/status", json={"status": "published"})
        await h.patch(
            f"{API}/admin/disciplines/{cid}", json={"direction": "algorithms", "level": "advanced"}
        )
        r = await h.post(f"{API}/admin/disciplines/{cid}/publish")
        assert r.status_code == 200, r.text
    return cid


async def test_cover_admin_flow_and_catalog(client: Client) -> None:
    h = client.http
    cid = await _course(client, publish=True)
    slug = (await h.get(f"{API}/admin/disciplines/{cid}")).json()["slug"]
    assert (await h.get(f"{API}/admin/disciplines/{cid}")).json()["cover_url"] is None

    r = await h.put(f"{API}/admin/disciplines/{cid}/cover", **upload(make_image((1920, 1080))))
    assert r.status_code == 200, r.text
    url = r.json()["cover_url"]
    assert (await h.get(f"{API}/admin/disciplines/{cid}")).json()["cover_url"] == url
    assert len(client.objects) == 3  # 1600, 800, 320

    listed = [x for x in (await h.get(f"{API}/disciplines")).json() if x["slug"] == slug]
    assert listed[0]["cover_url"] == url
    assert (await h.get(f"{API}/disciplines/{slug}")).json()["cover_url"] == url

    # замена удаляет старый файл
    first_id = uuid.UUID(url.rsplit("/", 1)[1])
    r = await h.put(f"{API}/admin/disciplines/{cid}/cover", **upload(make_image((800, 450))))
    assert r.json()["cover_url"] != url
    assert await client.session.get(File, first_id) is None
    assert len(client.objects) == 2  # 800 и 320

    assert (await h.delete(f"{API}/admin/disciplines/{cid}/cover")).status_code == 204
    assert (await h.get(f"{API}/disciplines/{slug}")).json()["cover_url"] is None
    assert client.objects == {}


async def test_cover_errors(client: Client) -> None:
    h = client.http
    cid = await _course(client)
    r = await h.put(f"{API}/admin/disciplines/{cid}/cover", **upload(make_image((320, 180))))
    assert r.status_code == 422 and r.json()["code"] == "IMAGE_TOO_SMALL"
    r = await h.put(f"{API}/admin/disciplines/{cid}/cover", **upload(b"x" * (10 * 1024 * 1024 + 1)))
    assert r.status_code == 413
    r = await h.put(
        f"{API}/admin/disciplines/{uuid.uuid4()}/cover", **upload(make_image((1280, 720)))
    )
    assert r.status_code == 404


async def test_cover_permissions(client: Client) -> None:
    h = client.http
    cid = await _course(client)  # курс администратора
    body = upload(make_image((1280, 720)))

    client.act_as(await client.user(UserRole.student))
    assert (await h.put(f"{API}/admin/disciplines/{cid}/cover", **body)).status_code == 403
    assert (await h.delete(f"{API}/admin/disciplines/{cid}/cover")).status_code == 403

    teacher: User = await client.user(UserRole.teacher)
    teacher.can_create_courses = True
    await client.session.flush()
    client.act_as(teacher)
    # чужой курс преподавателя — 404, как везде в админке
    assert (await h.put(f"{API}/admin/disciplines/{cid}/cover", **body)).status_code == 404
    assert (await h.delete(f"{API}/admin/disciplines/{cid}/cover")).status_code == 404
    # свой — можно
    own = await _course(client)
    r = await h.put(f"{API}/admin/disciplines/{own}/cover", **body)
    assert r.status_code == 200, r.text
    assert (await h.delete(f"{API}/admin/disciplines/{own}/cover")).status_code == 204


# ---------- выдача ----------


async def test_serve_picks_variant_and_cache_headers(client: Client) -> None:
    h = client.http
    cid = await _course(client)
    url = (
        await h.put(f"{API}/admin/disciplines/{cid}/cover", **upload(make_image((1920, 1080))))
    ).json()["cover_url"]
    sizes = {}
    for w in (None, 100, 320, 321, 800, 801, 5000):
        r = await h.get(url, params={} if w is None else {"w": w})
        assert r.status_code == 200 and r.headers["content-type"] == "image/webp"
        sizes[w] = decode(r.content).width
    assert sizes == {None: 1600, 100: 320, 320: 320, 321: 800, 800: 800, 801: 1600, 5000: 1600}

    # обложка публична: гость получает файл навсегда в кэше
    client.state.clear()
    r = await h.get(url)
    assert r.status_code == 200
    assert r.headers["cache-control"] == "public, max-age=31536000, immutable"


async def test_private_file_is_private(client: Client) -> None:
    h = client.http
    r = await h.post(f"{API}/files", **upload(make_image((10, 10))))
    assert r.status_code == 201, r.text
    r = await h.get(r.json()["url"])
    assert r.status_code == 200
    assert r.headers["cache-control"] == "private, max-age=3600"


async def test_etag_and_304(client: Client) -> None:
    client.act_as(await client.user())
    h = client.http
    url = (await h.put(f"{API}/me/avatar", **upload(make_image((256, 256))))).json()["avatar_url"]
    r = await h.get(url)
    etag = r.headers["etag"]
    assert etag.startswith('"') and etag.endswith('"')
    r = await h.get(url, headers={"If-None-Match": etag})
    assert r.status_code == 304 and r.content == b""
    assert r.headers["cache-control"].startswith("public")
    r = await h.get(url, headers={"If-None-Match": '"other"'})
    assert r.status_code == 200
