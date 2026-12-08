"""Справочник направлений курсов в админке (ТЗ бэкенда, 8; БД 1.8). Только администратор."""

import uuid
from typing import Any

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, Field

from app.api.deps import AdminUser, client_ip
from app.db.session import SessionDep
from app.services import audit
from app.services import directions as svc

router = APIRouter(prefix="/admin", tags=["admin"])


class DirectionPayload(BaseModel):
    slug: str = Field(max_length=80, pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")
    titles: dict[str, str]


class OrderPayload(BaseModel):
    ids: list[uuid.UUID]


@router.get("/directions")
async def list_directions(session: SessionDep, _: AdminUser) -> list[dict[str, Any]]:
    return await svc.list_all(session)


@router.post("/directions", status_code=201)
async def create_direction(
    body: DirectionPayload, request: Request, session: SessionDep, admin: AdminUser
) -> dict[str, Any]:
    out = await svc.create(session, body.slug, body.titles)
    await audit.record(
        session,
        "create_direction",
        admin.id,
        "direction",
        uuid.UUID(out["id"]),
        {"slug": body.slug},
        client_ip(request),
    )
    return out


# Маршрут /order объявлен раньше /{id}, чтобы слово «order» не принималось за id.
@router.put("/directions/order")
async def reorder_directions(
    body: OrderPayload, request: Request, session: SessionDep, admin: AdminUser
) -> list[dict[str, Any]]:
    out = await svc.reorder(session, body.ids)
    await audit.record(
        session,
        "reorder_directions",
        admin.id,
        "direction",
        None,
        {"ids": [str(i) for i in body.ids]},
        client_ip(request),
    )
    return out


@router.patch("/directions/{direction_id}")
async def update_direction(
    direction_id: uuid.UUID,
    body: DirectionPayload,
    request: Request,
    session: SessionDep,
    admin: AdminUser,
) -> dict[str, Any]:
    d = await svc.get(session, direction_id)
    out = await svc.update(session, d, body.slug, body.titles)
    await audit.record(
        session,
        "edit_direction",
        admin.id,
        "direction",
        d.id,
        {"slug": d.slug},
        client_ip(request),
    )
    return out


@router.delete("/directions/{direction_id}", status_code=204)
async def delete_direction(
    direction_id: uuid.UUID, request: Request, session: SessionDep, admin: AdminUser
) -> Response:
    d = await svc.get(session, direction_id)
    slug = d.slug
    await svc.delete(session, d)
    await audit.record(
        session,
        "delete_direction",
        admin.id,
        "direction",
        direction_id,
        {"slug": slug},
        client_ip(request),
    )
    return Response(status_code=204)
