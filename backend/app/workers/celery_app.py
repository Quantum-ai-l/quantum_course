from celery import Celery

from app.core.config import get_settings

settings = get_settings()

celery_app = Celery(
    "quantum",
    broker=settings.redis_url,
    backend=settings.redis_url,
    include=["app.workers.mail", "app.workers.simulation"],
)
celery_app.conf.update(
    task_default_queue="default",
    task_routes={
        "app.workers.simulation.*": {"queue": "sim"},
        "app.workers.content.*": {"queue": "content"},
    },
    timezone="UTC",
)


@celery_app.task(name="app.workers.ping")
def ping() -> str:
    return "pong"
