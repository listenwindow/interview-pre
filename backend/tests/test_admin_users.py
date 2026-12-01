import uuid
from collections.abc import AsyncIterator

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import settings
from app.core.security import hash_password
from app.db.session import get_db
from app.main import app
from app.models.user import User


@pytest_asyncio.fixture
async def admin_client() -> AsyncIterator[tuple[httpx.AsyncClient, async_sessionmaker[AsyncSession], str, str]]:
    test_engine = create_async_engine(settings.database_url, poolclass=NullPool)
    try:
        async with test_engine.connect() as connection:
            transaction = await connection.begin()
            sessions = async_sessionmaker(connection, expire_on_commit=False, join_transaction_mode="create_savepoint")
            username = f"admin_{uuid.uuid4().hex}"
            async with sessions() as db:
                db.add(User(username=username, password_hash=hash_password("admin-password"), role="admin"))
                await db.commit()

            async def override_db() -> AsyncIterator[AsyncSession]:
                async with sessions() as db:
                    yield db

            app.dependency_overrides[get_db] = override_db
            try:
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver") as client:
                    login = await client.post("/api/auth/login", json={"username": username, "password": "admin-password"})
                    assert login.status_code == 200
                    admin_token = client.cookies.get("access_token")
                    assert admin_token
                    yield client, sessions, username, admin_token
            finally:
                app.dependency_overrides.clear()
                await transaction.rollback()
    finally:
        await test_engine.dispose()


@pytest.mark.asyncio
async def test_admin_can_create_list_reset_and_disable_user(admin_client) -> None:
    client, sessions, _, admin_token = admin_client
    created = await client.post("/api/admin/users", json={"username": "managed-user"})
    assert created.status_code == 201
    data = created.api_data()
    assert data["role"] == "user"
    assert len(data["initial_password"]) >= 16

    duplicate = await client.post("/api/admin/users", json={"username": "managed-user"})
    assert duplicate.status_code == 409

    users = await client.get("/api/admin/users")
    assert users.status_code == 200
    matched = next(user for user in users.api_data() if user["username"] == "managed-user")
    assert matched["created_at"]

    reset = await client.post(f"/api/admin/users/{data['id']}/reset-password")
    assert reset.status_code == 200
    assert reset.api_data()["initial_password"] != data["initial_password"]
    old_login = await client.post("/api/auth/login", json={"username": "managed-user", "password": data["initial_password"]})
    assert old_login.status_code == 401
    new_login = await client.post("/api/auth/login", json={"username": "managed-user", "password": reset.api_data()["initial_password"]})
    assert new_login.status_code == 200
    new_token = new_login.cookies.get("access_token")
    assert new_token
    client.cookies.set("access_token", admin_token)

    disable = await client.patch(f"/api/admin/users/{data['id']}", json={"is_active": False})
    assert disable.status_code == 200 and disable.api_data()["is_active"] is False
    assert (await client.get("/api/auth/me", cookies={"access_token": new_token})).status_code == 401
    assert (await client.post("/api/auth/login", json={"username": "managed-user", "password": reset.api_data()["initial_password"]})).status_code == 401


@pytest.mark.asyncio
async def test_admin_can_set_custom_password(admin_client) -> None:
    client, _, _, _ = admin_client
    created = await client.post("/api/admin/users", json={"username": "pw-user"})
    assert created.status_code == 201
    user_id = created.api_data()["id"]
    old_password = created.api_data()["initial_password"]

    too_short = await client.patch(f"/api/admin/users/{user_id}/password", json={"new_password": "short"})
    assert too_short.status_code == 422
    missing = await client.patch("/api/admin/users/999999/password", json={"new_password": "brand-new-pass"})
    assert missing.status_code == 404

    changed = await client.patch(f"/api/admin/users/{user_id}/password", json={"new_password": "brand-new-pass"})
    assert changed.status_code == 204
    assert (await client.post("/api/auth/login", json={"username": "pw-user", "password": old_password})).status_code == 401
    assert (await client.post("/api/auth/login", json={"username": "pw-user", "password": "brand-new-pass"})).status_code == 200


@pytest.mark.asyncio
async def test_admin_routes_reject_anonymous_and_regular_user(admin_client) -> None:
    client, sessions, _, _ = admin_client
    assert (await client.get("/api/admin/users", headers={"cookie": ""})).status_code == 401
    assert (await client.post("/api/admin/users", json={"username": "denied"})).status_code == 201
    # 登录为普通用户后，所有管理端点都必须拒绝该身份。
    client.cookies.clear()
    login = await client.post("/api/auth/login", json={"username": "regular", "password": "regular-password"})
    assert login.status_code == 401
    async with sessions() as db:
        db.add(User(username="regular", password_hash=hash_password("regular-password"), role="user"))
        await db.commit()
    login = await client.post("/api/auth/login", json={"username": "regular", "password": "regular-password"})
    assert login.status_code == 200
    assert (await client.get("/api/admin/users")).status_code == 403
    assert (await client.post("/api/admin/users", json={"username": "denied-again"})).status_code == 403
    assert (await client.post("/api/admin/users/1/reset-password")).status_code == 403
    assert (await client.patch("/api/admin/users/1/password", json={"new_password": "hacked-pass-1"})).status_code == 403
    assert (await client.patch("/api/admin/users/1", json={"is_active": False})).status_code == 403


@pytest.mark.asyncio
async def test_reset_and_set_password_invalidate_existing_user_sessions(admin_client) -> None:
    client, _, _, admin_token = admin_client
    created = await client.post("/api/admin/users", json={"username": "session-user"})
    assert created.status_code == 201
    user_id = created.api_data()["id"]
    init_password = created.api_data()["initial_password"]

    # 用户登录并拿到 Cookie 与 Bearer Token
    client.cookies.clear()
    login1 = await client.post("/api/auth/login", json={"username": "session-user", "password": init_password})
    assert login1.status_code == 200
    token1 = login1.api_data()["access_token"]
    client.cookies.clear()
    assert (await client.get("/api/auth/me", headers={"Authorization": f"Bearer {token1}"})).status_code == 200

    # 管理员重置密码后，旧会话立即失效
    client.cookies.set("access_token", admin_token)
    reset = await client.post(f"/api/admin/users/{user_id}/reset-password")
    assert reset.status_code == 200
    client.cookies.clear()
    assert (await client.get("/api/auth/me", headers={"Authorization": f"Bearer {token1}"})).status_code == 401

    # 用户使用重置后密码登录，随后管理员直接设置新密码，旧会话再次立即失效
    login2 = await client.post("/api/auth/login", json={"username": "session-user", "password": reset.api_data()["initial_password"]})
    assert login2.status_code == 200
    token2 = login2.api_data()["access_token"]
    client.cookies.set("access_token", admin_token)
    set_pw = await client.patch(f"/api/admin/users/{user_id}/password", json={"new_password": "admin-set-pass-9"})
    assert set_pw.status_code == 204
    client.cookies.clear()
    assert (await client.get("/api/auth/me", headers={"Authorization": f"Bearer {token2}"})).status_code == 401


@pytest.mark.asyncio
async def test_admin_can_delete_regular_user_with_related_data_and_cannot_delete_admin(admin_client) -> None:
    from app.models.ai import AiConversation, AiMessage
    from app.models.public_bank import PublicCategory, PublicQuestion
    from app.models.review import ReviewRequest
    from app.models.user_bank import StarredQuestion, UserCategory, UserQuestion

    client, sessions, admin_username, admin_token = admin_client
    created = await client.post("/api/admin/users", json={"username": "to-be-deleted"})
    assert created.status_code == 201
    target_id = created.api_data()["id"]
    init_password = created.api_data()["initial_password"]

    # 为该用户准备全套关联私有数据：个人分类、个人题、收藏、AI 对话、投稿记录
    async with sessions() as db:
        admin_row = await db.scalar(select(User).where(User.username == admin_username))
        assert admin_row is not None
        pub_cat = PublicCategory(name=f"删人测试分类_{uuid.uuid4().hex[:6]}")
        db.add(pub_cat)
        await db.flush()
        pub_q = PublicQuestion(category_id=pub_cat.id, title="公共题保留", answer_md="保留答案")
        db.add(pub_q)
        await db.flush()

        u_cat = UserCategory(owner_id=target_id, name="用户分类")
        db.add(u_cat)
        await db.flush()
        u_q = UserQuestion(owner_id=target_id, category_id=u_cat.id, title="用户题", answer_md="答案", source_public_id=pub_q.id, source_version=1)
        db.add(u_q)
        await db.flush()
        db.add(StarredQuestion(owner_id=target_id, user_question_id=u_q.id))
        conv = AiConversation(user_id=target_id, user_question_id=u_q.id)
        db.add(conv)
        await db.flush()
        db.add(AiMessage(conversation_id=conv.id, role="user", content="hello"))
        db.add(ReviewRequest(
            user_id=target_id,
            type="edit_question",
            target_question_id=pub_q.id,
            proposed_title="改",
            proposed_answer_md="改答",
            reason="理由",
            status="pending",
        ))
        await db.commit()
        admin_id = admin_row.id
        pub_q_id = pub_q.id

    # 不能删除当前登录管理员，也不能删除不存在的账号
    assert (await client.delete(f"/api/admin/users/{admin_id}")).status_code == 400
    assert (await client.delete("/api/admin/users/999999")).status_code == 404

    # 正常删除普通用户（包含所有关联数据），不报外键冲突 500
    deleted = await client.delete(f"/api/admin/users/{target_id}")
    assert deleted.status_code == 204
    assert all(u["id"] != target_id for u in (await client.get("/api/admin/users")).api_data())

    # 删除后无法登录，且公共题不受影响
    assert (await client.post("/api/auth/login", json={"username": "to-be-deleted", "password": init_password})).status_code == 401
    client.cookies.set("access_token", admin_token)
    async with sessions() as db:
        assert await db.get(PublicQuestion, pub_q_id) is not None
        assert await db.get(User, target_id) is None
