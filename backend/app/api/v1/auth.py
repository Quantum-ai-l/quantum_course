from typing import Annotated

from fastapi import APIRouter, Cookie, Request, Response, status

from app.api.deps import client_ip
from app.core.config import get_settings
from app.db.session import SessionDep
from app.schemas.auth import (
    ForgotIn,
    LoginIn,
    RegisterIn,
    ResetIn,
    TokenIn,
    TokenOut,
    UserOut,
)
from app.services import auth
from app.services.auth import Tokens

router = APIRouter(prefix="/auth", tags=["auth"])

COOKIE = "refresh_token"
COOKIE_PATH = "/api/v1/auth"
RefreshCookie = Annotated[str | None, Cookie(alias=COOKIE)]


def _set_refresh(response: Response, raw: str) -> None:
    settings = get_settings()
    response.set_cookie(
        COOKIE,
        raw,
        max_age=settings.refresh_token_ttl_days * 86400,
        httponly=True,
        secure=not settings.is_local,
        samesite="lax",
        path=COOKIE_PATH,
    )


def _clear_refresh(response: Response) -> None:
    response.delete_cookie(COOKIE, path=COOKIE_PATH)


def _token_out(response: Response, t: Tokens) -> TokenOut:
    _set_refresh(response, t.refresh_token)
    return TokenOut(
        access_token=t.access_token, expires_in=t.expires_in, user=UserOut.model_validate(t.user)
    )


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(body: RegisterIn, session: SessionDep) -> dict[str, str]:
    """Регистрация (гость). Вход возможен после подтверждения почты."""
    await auth.register(session, body.email, body.password, body.full_name, body.locale)
    return {"status": "verification_sent"}


@router.post("/verify-email", status_code=status.HTTP_204_NO_CONTENT)
async def verify_email(body: TokenIn, session: SessionDep) -> None:
    await auth.verify_email(session, body.token)


@router.post("/login")
async def login(
    body: LoginIn, request: Request, response: Response, session: SessionDep
) -> TokenOut:
    """Access-токен в теле ответа, refresh — в HttpOnly-cookie."""
    tokens = await auth.login(
        session, body.email, body.password, client_ip(request), request.headers.get("User-Agent")
    )
    return _token_out(response, tokens)


@router.post("/refresh")
async def refresh(
    request: Request, response: Response, session: SessionDep, refresh_token: RefreshCookie = None
) -> TokenOut:
    tokens = await auth.refresh(
        session, refresh_token, client_ip(request), request.headers.get("User-Agent")
    )
    return _token_out(response, tokens)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    response: Response, session: SessionDep, refresh_token: RefreshCookie = None
) -> None:
    await auth.logout(session, refresh_token)
    _clear_refresh(response)


@router.post("/password/forgot", status_code=status.HTTP_204_NO_CONTENT)
async def forgot_password(body: ForgotIn, session: SessionDep) -> None:
    """Ответ одинаковый, есть такая почта или нет."""
    await auth.forgot_password(session, body.email)


@router.post("/password/reset", status_code=status.HTTP_204_NO_CONTENT)
async def reset_password(body: ResetIn, session: SessionDep) -> None:
    await auth.reset_password(session, body.token, body.password)
