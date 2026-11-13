import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, status
from sqlalchemy import select

from app.api.deps import CurrentUser
from app.core.errors import AppError
from app.db.session import SessionDep
from app.models import AuthSession
from app.schemas.auth import ChangePasswordIn, MeUpdateIn, SessionOut, UserOut
from app.services import auth

router = APIRouter(prefix="/me", tags=["me"])


@router.get("")
async def get_me(user: CurrentUser) -> UserOut:
    return UserOut.model_validate(user)


@router.patch("")
async def update_me(body: MeUpdateIn, user: CurrentUser, session: SessionDep) -> UserOut:
    if body.full_name is not None:
        user.full_name = body.full_name.strip()
    if body.locale is not None:
        user.locale = body.locale
    session.add(user)
    return UserOut.model_validate(user)


@router.post("/password", status_code=status.HTTP_204_NO_CONTENT)
async def change_password(body: ChangePasswordIn, user: CurrentUser, session: SessionDep) -> None:
    session.add(user)
    await auth.change_password(session, user, body.current_password, body.new_password)


@router.get("/sessions")
async def list_sessions(user: CurrentUser, session: SessionDep) -> list[SessionOut]:
    rows = await session.execute(
        select(AuthSession)
        .where(
            AuthSession.user_id == user.id,
            AuthSession.revoked_at.is_(None),
            AuthSession.expires_at > datetime.now(UTC),
        )
        .order_by(AuthSession.created_at.desc())
    )
    return [
        SessionOut(id=s.id, user_agent=s.user_agent, ip=str(s.ip) if s.ip else None,
                   created_at=s.created_at, expires_at=s.expires_at)
        for s in rows.scalars()
    ]


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_session(session_id: uuid.UUID, user: CurrentUser, session: SessionDep) -> None:
    sess = await session.get(AuthSession, session_id)
    # Чужая сессия — 404, а не 403 (ТЗ, раздел 5).
    if sess is None or sess.user_id != user.id:
        raise AppError(404, "NOT_FOUND", "Session not found")
    if sess.revoked_at is None:
        sess.revoked_at = datetime.now(UTC)
