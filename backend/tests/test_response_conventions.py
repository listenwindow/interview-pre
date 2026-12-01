"""统一响应规范的契约测试：直接断言信封结构，不经过测试侧解包。"""

import uuid
from collections.abc import AsyncIterator

import httpx
import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import settings
from app.core.security import hash_password
from app.db.session import get_db
from app.main import app
from app.models.user import User


@pytest_asyncio.fixture
async def admin_client() -> AsyncIterator[httpx.AsyncClient]:
    test_engine = create_async_engine(settings.database_url, poolclass=NullPool)
    try:
        async with test_engine.connect() as connection:
            transaction = await connection.begin()
            sessions = async_sessionmaker(connection, expire_on_commit=False, join_transaction_mode="create_savepoint")
            username = f"contract_{uuid.uuid4().hex}"
            async with sessions() as db:
                db.add(User(username=username, password_hash=hash_password("contract-password"), role="admin"))
                await db.commit()

            async def override_db() -> AsyncIterator[AsyncSession]:
                async with sessions() as db:
                    yield db

            app.dependency_overrides[get_db] = override_db
            try:
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver") as client:
                    login = await client.post(
                        "/api/auth/login", json={"username": username, "password": "contract-password"}
                    )
                    token = login.json()["data"]["access_token"]
                    client.headers["Authorization"] = f"Bearer {token}"
                    yield client
            finally:
                app.dependency_overrides.clear()
                await transaction.rollback()
    finally:
        await test_engine.dispose()


@pytest.mark.asyncio
async def test_success_envelope(admin_client: httpx.AsyncClient) -> None:
    response = await admin_client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"code": 200, "message": "success", "data": {"status": "ok"}}


@pytest.mark.asyncio
async def test_not_found_envelope(admin_client: httpx.AsyncClient) -> None:
    response = await admin_client.get("/api/does-not-exist")
    assert response.status_code == 404
    assert response.json() == {"code": 40400, "message": "请求的资源不存在", "data": None}


@pytest.mark.asyncio
async def test_business_error_envelope(admin_client: httpx.AsyncClient) -> None:
    response = await admin_client.post("/api/auth/login", json={"username": "ghost", "password": "whatever"})
    assert response.status_code == 401
    assert response.json() == {"code": 40100, "message": "账号不存在", "data": None}


@pytest.mark.asyncio
async def test_validation_error_envelope(admin_client: httpx.AsyncClient) -> None:
    response = await admin_client.post("/api/auth/login", json={"username": "only-name"})
    assert response.status_code == 422
    payload = response.json()
    assert payload["code"] == 42200
    assert payload["message"] == "参数校验失败"
    assert payload["data"] is None
    assert payload["errors"][0]["field"] == "password"


@pytest.mark.asyncio
async def test_create_returns_201_with_location_and_delete_returns_204(admin_client: httpx.AsyncClient) -> None:
    name = f"created_{uuid.uuid4().hex[:8]}"
    created = await admin_client.post("/api/admin/users", json={"username": name})
    assert created.status_code == 201
    payload = created.json()
    assert payload["code"] == 200 and payload["message"] == "success"
    assert payload["data"]["username"] == name
    assert payload["data"]["initial_password"]
    assert created.headers["location"] == f"/api/admin/users/{payload['data']['id']}"

    deleted = await admin_client.delete(f"/api/admin/users/{payload['data']['id']}")
    assert deleted.status_code == 204
    assert deleted.content == b""


@pytest.mark.asyncio
async def test_list_supports_pagination_meta(admin_client: httpx.AsyncClient) -> None:
    response = await admin_client.get("/api/admin/users", params={"page": 1, "per_page": 2})
    assert response.status_code == 200
    payload = response.json()
    assert isinstance(payload["data"], list) and len(payload["data"]) <= 2
    meta = payload["meta"]
    assert meta["currentPage"] == 1
    assert meta["perPage"] == 2
    assert meta["total"] >= len(payload["data"])
    assert meta["lastPage"] >= 1


@pytest.mark.asyncio
async def test_list_without_pagination_keeps_returning_all(admin_client: httpx.AsyncClient) -> None:
    response = await admin_client.get("/api/admin/users")
    payload = response.json()
    assert response.status_code == 200
    assert isinstance(payload["data"], list)
    assert payload["meta"]["total"] == len(payload["data"])
