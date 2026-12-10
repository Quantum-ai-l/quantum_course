"""Профиль для приложения. Имя, язык, пароль и сессии меняются через Better Auth."""

from typing import Annotated

from fastapi import APIRouter, UploadFile
from fastapi.params import File as FileParam

from app.api.deps import CurrentUser
from app.core import ratelimit
from app.core.errors import AppError
from app.db.session import SessionDep
from app.schemas.users import UserOut
from app.services import images

router = APIRouter(prefix="/me", tags=["me"])

AVATAR_RATE_LIMIT = 10  # загрузок в час на пользователя (ТЗ бэкенда, 10.1)
AVATAR_RATE_WINDOW_SEC = 3600


@router.get("")
async def get_me(user: CurrentUser) -> UserOut:
    return UserOut.model_validate(user)


@router.put("/avatar")
async def put_avatar(
    file: Annotated[UploadFile, FileParam()], session: SessionDep, user: CurrentUser
) -> UserOut:
    if await ratelimit.hit(f"avatar:user:{user.id}", AVATAR_RATE_WINDOW_SEC) > AVATAR_RATE_LIMIT:
        raise AppError(
            429,
            "RATE_LIMITED",
            "Too many avatar uploads",
            headers={"Retry-After": str(AVATAR_RATE_WINDOW_SEC)},
        )
    data = await file.read(images.AVATAR.max_bytes + 1)
    new = await images.save_image(session, user.id, data, images.AVATAR, "avatar")
    old_id, user.avatar_file_id = user.avatar_file_id, new.id
    await session.flush()
    await images.delete_file(session, old_id)
    return UserOut.model_validate(user)


@router.delete("/avatar", status_code=204)
async def delete_avatar(session: SessionDep, user: CurrentUser) -> None:
    old_id, user.avatar_file_id = user.avatar_file_id, None
    await session.flush()
    await images.delete_file(session, old_id)
