"""Выдать роль администратора: `make admin EMAIL=…` / `.\\make.ps1 admin <почта>`.

Пользователь сначала регистрируется сам (почта, ссылка или соцсеть), затем
эта команда делает его администратором. Действует сразу: FastAPI берёт роль из базы.
"""

import asyncio
import sys

from sqlalchemy import func, select

from app.db.session import SessionLocal, engine
from app.models import AuditLog, User
from app.models.common import UserRole


async def main(email: str) -> int:
    async with SessionLocal() as s, s.begin():
        user = (
            await s.execute(select(User).where(func.lower(User.email) == email.lower()))
        ).scalar_one_or_none()
        if user is None:
            print(f"admin: пользователь {email} не найден — сначала зарегистрируйтесь")
            return 1
        if user.role == UserRole.admin:
            print(f"admin: {email} уже администратор")
            return 0
        old = user.role
        user.role = UserRole.admin
        s.add(
            AuditLog(
                action="change_role",
                entity_type="user",
                entity_id=user.id,
                data={"from": old.value, "to": "admin", "via": "make admin"},
            )
        )
    await engine.dispose()
    print(f"admin: {email} теперь администратор")
    return 0


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print("использование: python -m app.make_admin <почта>")
        sys.exit(2)
    sys.exit(asyncio.run(main(sys.argv[1])))
