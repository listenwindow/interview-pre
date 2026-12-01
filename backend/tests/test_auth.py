import uuid
from collections.abc import AsyncIterator
from types import SimpleNamespace

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import settings
from app.core.security import create_access_token, hash_password
from app.db.session import get_db
from app.main import app
from app.models.user import User
from scripts import init_admin as admin_script


@pytest_asyncio.fixture
async def auth_context() -> AsyncIterator[tuple[httpx.AsyncClient, async_sessionmaker[AsyncSession], str]]:
    # Test-created rows are rolled back together; never remove pre-existing database data.
    test_engine = create_async_engine(settings.database_url, poolclass=NullPool)
    try:
        async with test_engine.connect() as connection:
            transaction = await connection.begin()
            sessions = async_sessionmaker(connection, expire_on_commit=False, join_transaction_mode="create_savepoint")
            username = f"test_{uuid.uuid4().hex}"
            async with sessions() as db:
                db.add(User(username=username, password_hash=hash_password("old-password"), role="admin"))
                await db.commit()

            async def override_db() -> AsyncIterator[AsyncSession]:
                async with sessions() as db:
                    yield db

            app.dependency_overrides[get_db] = override_db
            try:
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver") as client:
                    yield client, sessions, username
            finally:
                app.dependency_overrides.clear()
                await transaction.rollback()
    finally:
        await test_engine.dispose()


@pytest.mark.asyncio
async def test_login_and_me(auth_context) -> None:
    client, _, username = auth_context
    result = await client.post("/api/auth/login", json={"username": username, "password": "old-password"})
    assert result.status_code == 200
    assert result.api_data()["role"] == "admin"
    assert "password_hash" not in result.api_data()
    assert "httponly" in result.headers["set-cookie"].lower()
    assert "samesite=lax" in result.headers["set-cookie"].lower()
    assert (await client.get("/api/auth/me")).api_data()["username"] == username


@pytest.mark.asyncio
async def test_login_failure_reasons_are_explicit(auth_context) -> None:
    client, _, username = auth_context
    cases = [
        (username, "wrong-password", "密码错误"),
        ("missing", "old-password", "账号不存在"),
    ]
    for name, password, detail in cases:
        result = await client.post("/api/auth/login", json={"username": name, "password": password})
        assert result.status_code == 401
        assert result.api_payload()["message"] == detail


@pytest.mark.asyncio
async def test_me_without_cookie(auth_context) -> None:
    client, _, _ = auth_context
    assert (await client.get("/api/auth/me")).status_code == 401


@pytest.mark.asyncio
async def test_change_password_and_logout(auth_context) -> None:
    client, _, username = auth_context
    await client.post("/api/auth/login", json={"username": username, "password": "old-password"})
    response = await client.post(
        "/api/auth/change-password", json={"old_password": "old-password", "new_password": "new-password"}
    )
    assert response.status_code == 204
    await client.post("/api/auth/logout")
    assert (await client.get("/api/auth/me")).status_code == 401
    assert (await client.post("/api/auth/login", json={"username": username, "password": "old-password"})).status_code == 401
    assert (await client.post("/api/auth/login", json={"username": username, "password": "new-password"})).status_code == 200


@pytest.mark.asyncio
async def test_disabled_user_and_invalid_token_rejected(auth_context) -> None:
    client, sessions, username = auth_context
    async with sessions() as db:
        user = await db.scalar(select(User).where(User.username == username))
        assert user is not None
        client.cookies.set("access_token", create_access_token(user.id))
        user.is_active = False
        await db.commit()
    assert (await client.get("/api/auth/me")).status_code == 401
    assert (await client.post("/api/auth/login", json={"username": username, "password": "old-password"})).status_code == 401
    client.cookies.set("access_token", "invalid")
    assert (await client.get("/api/auth/me")).status_code == 401


@pytest.mark.asyncio
async def test_init_admin_is_idempotent(auth_context, monkeypatch) -> None:
    _, sessions, _ = auth_context
    username = f"admin_{uuid.uuid4().hex}"
    monkeypatch.setattr(admin_script, "SessionLocal", sessions)
    monkeypatch.setattr(admin_script, "settings", SimpleNamespace(admin_username=username, admin_password="test-password"))
    assert await admin_script.init_admin() is True
    assert await admin_script.init_admin() is False
    async with sessions() as db:
        user = await db.scalar(select(User).where(User.username == username))
        assert user is not None and user.role == "admin"


@pytest.mark.asyncio
async def test_login_returns_bearer_token_and_change_password_invalidates_old_sessions(auth_context) -> None:
    client, _, username = auth_context
    login = await client.post("/api/auth/login", json={"username": username, "password": "old-password"})
    assert login.status_code == 200
    body = login.api_data()
    token = body["access_token"]
    assert body["token_type"] == "bearer"
    assert token and body["expires_at"]
    old_cookie = client.cookies.get("access_token")
    assert old_cookie == token

    # 清除 Cookie 后仅凭 Authorization Bearer 凭证依然可以直接访问受保护接口
    client.cookies.clear()
    me_with_bearer = await client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me_with_bearer.status_code == 200 and me_with_bearer.api_data()["username"] == username

    # 修改密码后，旧 Cookie 和旧 Bearer token 必须立即失效
    changed = await client.post(
        "/api/auth/change-password",
        json={"old_password": "old-password", "new_password": "new-password-123"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert changed.status_code == 204
    assert (await client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})).status_code == 401
    client.cookies.set("access_token", old_cookie)
    assert (await client.get("/api/auth/me")).status_code == 401

    # 重新登录后获得的新 token 正常生效
    client.cookies.clear()
    relogin = await client.post("/api/auth/login", json={"username": username, "password": "new-password-123"})
    assert relogin.status_code == 200
    new_token = relogin.api_data()["access_token"]
    client.cookies.clear()
    assert (await client.get("/api/auth/me", headers={"Authorization": f"Bearer {new_token}"})).status_code == 200
