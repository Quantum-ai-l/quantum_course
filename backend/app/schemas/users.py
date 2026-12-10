import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict

Locale = Literal["kk", "ru", "en"]


class UserOut(BaseModel):
    """Текущий пользователь. Роль `student` в интерфейсе называется «пользователь»."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    email: str
    full_name: str
    image_url: str | None
    avatar_url: str | None
    role: Literal["student", "teacher", "admin"]
    locale: Locale
    lab_access: bool
