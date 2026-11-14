"""Профиль для приложения. Имя, язык, пароль и сессии меняются через Better Auth."""

from fastapi import APIRouter

from app.api.deps import CurrentUser
from app.schemas.users import UserOut

router = APIRouter(prefix="/me", tags=["me"])


@router.get("")
async def get_me(user: CurrentUser) -> UserOut:
    return UserOut.model_validate(user)
