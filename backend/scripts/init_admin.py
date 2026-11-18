"""Create the first admin with ADMIN_USERNAME and ADMIN_PASSWORD from the environment."""

import asyncio

from sqlalchemy import select

from app.core.config import settings
from app.core.security import hash_password
from app.db.session import SessionLocal, engine
from app.models.user import User


async def init_admin() -> bool:
    if not settings.admin_username or not settings.admin_password:
        raise ValueError("Set ADMIN_USERNAME and ADMIN_PASSWORD before initializing the admin")

    async with SessionLocal() as db:
        existing = await db.scalar(select(User).where(User.username == settings.admin_username))
        if existing is not None:
            print(f"User {settings.admin_username!r} already exists; no changes made")
            return False
        db.add(User(username=settings.admin_username, password_hash=hash_password(settings.admin_password), role="admin"))
        await db.commit()
        print(f"Created admin {settings.admin_username!r}")
        return True


async def main() -> None:
    try:
        await init_admin()
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
