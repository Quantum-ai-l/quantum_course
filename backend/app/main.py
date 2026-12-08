import uuid

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1 import (
    admin_content,
    admin_courses,
    admin_directions,
    admin_lessons,
    admin_users,
    catalog,
    circuits,
    files,
    health,
    learning,
    me,
    simulations,
)
from app.core.config import get_settings
from app.core.errors import install_error_handlers

settings = get_settings()

app = FastAPI(title="QazQuantum API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Request-ID", "Retry-After"],
)
install_error_handlers(app)


@app.middleware("http")
async def request_id_middleware(request: Request, call_next):  # type: ignore[no-untyped-def]
    """Каждый ответ содержит X-Request-ID (тот же id попадёт в логи)."""
    request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex
    response: Response = await call_next(request)
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


app.include_router(health.router)  # /health и /ready без префикса, для проверок контейнеров
api_prefix = "/api/v1"
app.include_router(health.router, prefix=api_prefix)
app.include_router(me.router, prefix=api_prefix)
app.include_router(catalog.router, prefix=api_prefix)
app.include_router(admin_lessons.router, prefix=api_prefix)
app.include_router(admin_courses.router, prefix=api_prefix)
app.include_router(admin_content.router, prefix=api_prefix)
app.include_router(admin_directions.router, prefix=api_prefix)
app.include_router(admin_users.router, prefix=api_prefix)
app.include_router(learning.router, prefix=api_prefix)
app.include_router(files.router, prefix=api_prefix)
app.include_router(simulations.router, prefix=api_prefix)
app.include_router(circuits.router, prefix=api_prefix)
