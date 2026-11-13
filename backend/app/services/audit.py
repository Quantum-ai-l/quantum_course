import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.db.ids import uuid7
from app.models import AuditLog


async def record(
    session: AsyncSession,
    action: str,
    actor_id: uuid.UUID | None,
    entity_type: str | None = None,
    entity_id: uuid.UUID | None = None,
    data: dict[str, Any] | None = None,
    ip: str | None = None,
) -> None:
    session.add(
        AuditLog(
            id=uuid7(),
            action=action,
            actor_id=actor_id,
            entity_type=entity_type,
            entity_id=entity_id,
            data=data or {},
            ip=ip,
        )
    )
