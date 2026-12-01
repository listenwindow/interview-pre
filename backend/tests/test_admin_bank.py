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
from app.models.public_bank import PublicCategory, PublicQuestion
from app.models.user import User
from app.models.user_bank import UserCategory, UserQuestion


@pytest_asyncio.fixture
async def bank_context() -> AsyncIterator[tuple[httpx.AsyncClient, async_sessionmaker[AsyncSession], str, str]]:
    test_engine = create_async_engine(settings.database_url, poolclass=NullPool)
    try:
        async with test_engine.connect() as connection:
            transaction = await connection.begin()
            sessions = async_sessionmaker(connection, expire_on_commit=False, join_transaction_mode="create_savepoint")
            suffix = uuid.uuid4().hex
            admin_name, user_name = f"bank_admin_{suffix}", f"bank_user_{suffix}"
            async with sessions() as db:
                db.add_all([
                    User(username=admin_name, password_hash=hash_password("password"), role="admin"),
                    User(username=user_name, password_hash=hash_password("password"), role="user"),
                ])
                await db.commit()

            async def override_db() -> AsyncIterator[AsyncSession]:
                async with sessions() as db:
                    yield db

            app.dependency_overrides[get_db] = override_db
            try:
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver") as client:
                    yield client, sessions, admin_name, user_name
            finally:
                app.dependency_overrides.clear()
                await transaction.rollback()
    finally:
        await test_engine.dispose()


@pytest.mark.asyncio
async def test_admin_public_bank_crud_and_reorder(bank_context) -> None:
    client, _, admin_name, _ = bank_context
    login = await client.post("/api/auth/login", json={"username": admin_name, "password": "password"})
    assert login.status_code == 200

    first = await client.post("/api/admin/categories", json={"name": "数据库"})
    second = await client.post("/api/admin/categories", json={"name": "Python"})
    assert first.status_code == second.status_code == 201
    category_id, second_id = first.api_data()["id"], second.api_data()["id"]
    assert (await client.post("/api/admin/categories", json={"name": "数据库"})).status_code == 409
    assert (await client.patch(f"/api/admin/categories/{second_id}", json={"name": "语言"})).status_code == 200
    assert (await client.put("/api/admin/categories/reorder", json={"ids": [second_id, category_id]})).api_data()[0]["id"] == second_id

    created = await client.post("/api/admin/questions", json={"category_id": category_id, "title": "索引是什么？", "answer_md": "答案"})
    assert created.status_code == 201
    question_id = created.api_data()["id"]
    assert (await client.post("/api/admin/questions", json={"category_id": category_id, "title": "第二题", "answer_md": "答案"})).status_code == 201
    assert (await client.put(f"/api/admin/questions/reorder?category_id={category_id}", json={"ids": [question_id + 1, question_id]})).status_code == 200
    assert (await client.get(f"/api/admin/questions?category_id={category_id}")).api_data()[0]["id"] == question_id + 1
    assert (await client.delete(f"/api/admin/categories/{category_id}")).status_code == 409
    assert (await client.patch(f"/api/admin/questions/{question_id}", json={"category_id": category_id, "title": "索引更新", "answer_md": "更新答案"})).api_data()["version"] == 2
    assert (await client.delete(f"/api/admin/questions/{question_id}")).status_code == 204
    assert (await client.delete(f"/api/admin/questions/{question_id + 1}")).status_code == 204
    assert (await client.delete(f"/api/admin/categories/{category_id}")).status_code == 204


@pytest.mark.asyncio
async def test_admin_bank_rejects_non_admin(bank_context) -> None:
    client, _, _, user_name = bank_context
    assert (await client.post("/api/auth/login", json={"username": user_name, "password": "password"})).status_code == 200
    assert (await client.get("/api/admin/categories")).status_code == 403
    assert (await client.post("/api/admin/categories", json={"name": "越权分类"})).status_code == 403
    assert (await client.get("/api/admin/questions")).status_code == 403
    assert (await client.post("/api/admin/questions", json={"category_id": 1, "title": "越权题", "answer_md": "x"})).status_code == 403


@pytest.mark.asyncio
async def test_public_bank_requires_login_and_returns_lightweight_lists(bank_context) -> None:
    client, sessions, admin_name, user_name = bank_context
    assert (await client.get("/api/public/categories")).status_code == 401
    await client.post("/api/auth/login", json={"username": admin_name, "password": "password"})
    category = await client.post("/api/admin/categories", json={"name": "算法"})
    question = await client.post("/api/admin/questions", json={"category_id": category.api_data()["id"], "title": "排序算法", "answer_md": "<完整答案>"})
    category_id, question_id = category.api_data()["id"], question.api_data()["id"]
    client.cookies.clear()
    await client.post("/api/auth/login", json={"username": user_name, "password": "password"})
    brief = await client.get(f"/api/public/categories/{category_id}/questions")
    assert brief.status_code == 200 and brief.api_data() == [{"id": question_id, "title": "排序算法", "sort_order": 0}]
    detail = await client.get(f"/api/public/questions/{question_id}")
    assert detail.status_code == 200 and detail.api_data()["answer_md"] == "<完整答案>"


@pytest.mark.asyncio
async def test_public_question_edits_propagate_and_deletes_preserve_copies(bank_context) -> None:
    client, sessions, admin_name, user_name = bank_context
    await client.post("/api/auth/login", json={"username": admin_name, "password": "password"})
    category = await client.post("/api/admin/categories", json={"name": "传播测试"})
    question = await client.post("/api/admin/questions", json={"category_id": category.api_data()["id"], "title": "原题", "answer_md": "原答案"})
    question_id, category_id = question.api_data()["id"], category.api_data()["id"]
    async with sessions() as db:
        owner = await db.scalar(select(User).where(User.username == user_name))
        assert owner is not None
        personal_category = UserCategory(owner_id=owner.id, name="副本")
        db.add(personal_category)
        await db.flush()
        copies = [
            UserQuestion(owner_id=owner.id, category_id=personal_category.id, title="旧副本", answer_md="旧答案", source_public_id=question_id, source_version=1),
            UserQuestion(owner_id=owner.id, category_id=personal_category.id, title="旧副本二", answer_md="旧答案二", source_public_id=question_id, source_version=1),
            UserQuestion(owner_id=owner.id, category_id=personal_category.id, title="独立题", answer_md="独立答案"),
        ]
        db.add_all(copies)
        await db.commit()
        copy_ids = [copy.id for copy in copies]

    edit = await client.patch(f"/api/admin/questions/{question_id}", json={"category_id": category_id, "title": "新题", "answer_md": "新答案"})
    assert edit.status_code == 200 and edit.api_data()["version"] == 2
    async with sessions() as db:
        updated = list((await db.scalars(select(UserQuestion).where(UserQuestion.id.in_(copy_ids)).order_by(UserQuestion.id))).all())
        assert updated[0].title == updated[1].title == "新题"
        assert updated[0].answer_md == updated[1].answer_md == "新答案"
        assert updated[0].source_version == updated[1].source_version == 2
        assert updated[2].title == "独立题"

    assert (await client.delete(f"/api/admin/questions/{question_id}")).status_code == 204
    async with sessions() as db:
        remaining = list((await db.scalars(select(UserQuestion).where(UserQuestion.id.in_(copy_ids)).order_by(UserQuestion.id))).all())
        assert len(remaining) == 3
        assert remaining[0].source_public_id is remaining[1].source_public_id is None
        assert remaining[0].source_version is remaining[1].source_version is None
        assert remaining[2].source_public_id is None


@pytest.mark.asyncio
async def test_public_categories_include_question_count_and_admin_stats(bank_context) -> None:
    client, _, admin_name, user_name = bank_context
    assert (await client.post("/api/auth/login", json={"username": admin_name, "password": "password"})).status_code == 200
    before = (await client.get("/api/admin/stats")).api_data()

    cat_a = (await client.post("/api/admin/categories", json={"name": f"统计分类A_{uuid.uuid4().hex[:6]}"})).api_data()
    cat_b = (await client.post("/api/admin/categories", json={"name": f"统计分类B_{uuid.uuid4().hex[:6]}"})).api_data()
    await client.post("/api/admin/questions", json={"category_id": cat_a["id"], "title": "题1", "answer_md": "答1"})
    await client.post("/api/admin/questions", json={"category_id": cat_a["id"], "title": "题2", "answer_md": "答2"})

    after = (await client.get("/api/admin/stats")).api_data()
    assert after["categories"] == before["categories"] + 2
    assert after["questions"] == before["questions"] + 2
    assert after["users"] == before["users"]
    assert "pending_reviews" in after

    # 切换普通用户：不能访问 /api/admin/stats，可读取带 question_count 的公共分类
    client.cookies.clear()
    assert (await client.post("/api/auth/login", json={"username": user_name, "password": "password"})).status_code == 200
    assert (await client.get("/api/admin/stats")).status_code == 403
    pub_cats = (await client.get("/api/public/categories")).api_data()
    counts = {item["id"]: item["question_count"] for item in pub_cats}
    assert counts[cat_a["id"]] == 2
    assert counts[cat_b["id"]] == 0
