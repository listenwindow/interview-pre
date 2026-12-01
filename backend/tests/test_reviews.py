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
from app.models.public_bank import PublicQuestion
from app.models.user import User
from app.models.user_bank import UserCategory, UserQuestion


@pytest_asyncio.fixture
async def review_context() -> AsyncIterator[tuple[httpx.AsyncClient, async_sessionmaker[AsyncSession], str, str, str]]:
    test_engine = create_async_engine(settings.database_url, poolclass=NullPool)
    try:
        async with test_engine.connect() as connection:
            transaction = await connection.begin()
            sessions = async_sessionmaker(connection, expire_on_commit=False, join_transaction_mode="create_savepoint")
            suffix = uuid.uuid4().hex
            admin_name, user_a, user_b = f"rv_admin_{suffix}", f"rv_a_{suffix}", f"rv_b_{suffix}"
            async with sessions() as db:
                db.add_all([
                    User(username=admin_name, password_hash=hash_password("password"), role="admin"),
                    User(username=user_a, password_hash=hash_password("password"), role="user"),
                    User(username=user_b, password_hash=hash_password("password"), role="user"),
                ])
                await db.commit()

            async def override_db() -> AsyncIterator[AsyncSession]:
                async with sessions() as db:
                    yield db

            app.dependency_overrides[get_db] = override_db
            try:
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver") as client:
                    yield client, sessions, admin_name, user_a, user_b
            finally:
                app.dependency_overrides.clear()
                await transaction.rollback()
    finally:
        await test_engine.dispose()


async def login(client: httpx.AsyncClient, username: str) -> None:
    assert (await client.post("/api/auth/login", json={"username": username, "password": "password"})).status_code == 200


async def make_public_question(client: httpx.AsyncClient, admin_name: str, title: str = "原题") -> tuple[int, int]:
    await login(client, admin_name)
    category = (await client.post("/api/admin/categories", json={"name": f"审核分类_{uuid.uuid4().hex[:8]}"})).api_data()
    question = (await client.post("/api/admin/questions", json={"category_id": category["id"], "title": title, "answer_md": "原答案"})).api_data()
    return category["id"], question["id"]


@pytest.mark.asyncio
async def test_submit_new_question_validation_and_duplicate(review_context) -> None:
    client, _, admin_name, user_a, _ = review_context
    category_id, _ = await make_public_question(client, admin_name)
    client.cookies.clear()
    await login(client, user_a)

    missing = await client.post("/api/review-requests", json={"type": "new_question", "proposed_title": "新题", "proposed_answer_md": "答案", "reason": "补充"})
    assert missing.status_code == 422
    bad_target = await client.post("/api/review-requests", json={"type": "new_question", "suggested_category_id": category_id, "target_question_id": 1, "proposed_title": "新题", "proposed_answer_md": "答案", "reason": "补充"})
    assert bad_target.status_code == 422

    payload = {"type": "new_question", "suggested_category_id": category_id, "proposed_title": "新题", "proposed_answer_md": "答案", "reason": "补充"}
    created = await client.post("/api/review-requests", json=payload)
    assert created.status_code == 201 and created.api_data()["status"] == "pending"
    assert (await client.post("/api/review-requests", json=payload)).status_code == 409
    assert (await client.post("/api/review-requests", json={**payload, "suggested_category_id": 999999})).status_code == 404


@pytest.mark.asyncio
async def test_submit_edit_question_and_mine_isolation(review_context) -> None:
    client, _, admin_name, user_a, user_b = review_context
    _, question_id = await make_public_question(client, admin_name)
    client.cookies.clear()
    await login(client, user_a)

    missing_target = await client.post("/api/review-requests", json={"type": "edit_question", "proposed_title": "改", "proposed_answer_md": "答案", "reason": "改进"})
    assert missing_target.status_code == 422
    payload = {"type": "edit_question", "target_question_id": question_id, "proposed_title": "改进标题", "proposed_answer_md": "改进答案", "reason": "改进"}
    assert (await client.post("/api/review-requests", json=payload)).status_code == 201
    assert (await client.post("/api/review-requests", json={**payload, "proposed_title": "另一个标题"})).status_code == 409

    mine = (await client.get("/api/review-requests/mine")).api_data()
    assert len(mine) == 1 and mine[0]["proposed_title"] == "改进标题"
    client.cookies.clear()
    await login(client, user_b)
    assert (await client.get("/api/review-requests/mine")).api_data() == []
    assert (await client.get("/api/admin/review-requests")).status_code == 403


@pytest.mark.asyncio
async def test_admin_approve_new_question(review_context) -> None:
    client, sessions, admin_name, user_a, _ = review_context
    category_id, _ = await make_public_question(client, admin_name)
    client.cookies.clear()
    await login(client, user_a)
    review = (await client.post("/api/review-requests", json={"type": "new_question", "suggested_category_id": category_id, "proposed_title": "投稿新题", "proposed_answer_md": "投稿答案", "reason": "补充"})).api_data()

    client.cookies.clear()
    await login(client, admin_name)
    listed = (await client.get("/api/admin/review-requests?status=pending")).api_data()
    assert any(item["id"] == review["id"] and item["username"] == user_a for item in listed)
    approved = await client.post(f"/api/admin/review-requests/{review['id']}/approve")
    assert approved.status_code == 200 and approved.api_data()["status"] == "approved"
    assert (await client.post(f"/api/admin/review-requests/{review['id']}/approve")).status_code == 409

    questions = (await client.get(f"/api/admin/questions?category_id={category_id}")).api_data()
    assert questions[-1]["title"] == "投稿新题" and questions[-1]["answer_md"] == "投稿答案"


@pytest.mark.asyncio
async def test_admin_approve_edit_propagates_and_reject(review_context) -> None:
    client, sessions, admin_name, user_a, _ = review_context
    category_id, question_id = await make_public_question(client, admin_name)
    async with sessions() as db:
        owner = await db.scalar(select(User).where(User.username == user_a))
        personal = UserCategory(owner_id=owner.id, name="个人")
        db.add(personal)
        await db.flush()
        copy = UserQuestion(owner_id=owner.id, category_id=personal.id, title="旧副本", answer_md="旧答案", source_public_id=question_id, source_version=1)
        db.add(copy)
        await db.commit()
        copy_id = copy.id

    client.cookies.clear()
    await login(client, user_a)
    edit_review = (await client.post("/api/review-requests", json={"type": "edit_question", "target_question_id": question_id, "proposed_title": "改进标题", "proposed_answer_md": "改进答案", "reason": "改进"})).api_data()
    new_review = (await client.post("/api/review-requests", json={"type": "new_question", "suggested_category_id": category_id, "proposed_title": "将被驳回", "proposed_answer_md": "答案", "reason": "补充"})).api_data()

    client.cookies.clear()
    await login(client, admin_name)
    approved = await client.post(f"/api/admin/review-requests/{edit_review['id']}/approve")
    assert approved.status_code == 200
    async with sessions() as db:
        public = await db.get(PublicQuestion, question_id)
        assert public.title == "改进标题" and public.answer_md == "改进答案" and public.version == 2
        updated_copy = await db.get(UserQuestion, copy_id)
        assert updated_copy.title == "改进标题" and updated_copy.answer_md == "改进答案" and updated_copy.source_version == 2

    assert (await client.post(f"/api/admin/review-requests/{new_review['id']}/reject", json={"admin_note": "  "})).status_code == 422
    rejected = await client.post(f"/api/admin/review-requests/{new_review['id']}/reject", json={"admin_note": "内容不完整"})
    assert rejected.status_code == 200 and rejected.api_data()["admin_note"] == "内容不完整"
    assert (await client.post(f"/api/admin/review-requests/{new_review['id']}/approve")).status_code == 409
    titles = [q["title"] for q in (await client.get(f"/api/admin/questions?category_id={category_id}")).api_data()]
    assert "将被驳回" not in titles
    assert (await client.get("/api/admin/review-requests?status=rejected")).api_data()[0]["id"] == new_review["id"]


@pytest.mark.asyncio
async def test_delete_public_question_and_category_with_review_requests_sets_null(review_context) -> None:
    client, _, admin_name, user_a, _ = review_context
    category_id, question_id = await make_public_question(client, admin_name, title="待删公共题")

    client.cookies.clear()
    await login(client, user_a)
    edit_rv = await client.post(
        "/api/review-requests",
        json={"type": "edit_question", "target_question_id": question_id, "proposed_title": "改题", "proposed_answer_md": "改答", "reason": "改进"},
    )
    new_rv = await client.post(
        "/api/review-requests",
        json={"type": "new_question", "suggested_category_id": category_id, "proposed_title": "新题", "proposed_answer_md": "新答", "reason": "补充"},
    )
    assert edit_rv.status_code == 201 and new_rv.status_code == 201

    # 即使存在关联投稿记录，管理员仍可正常删除公共题与空分类，且投稿外键置空不报 500
    client.cookies.clear()
    await login(client, admin_name)
    assert (await client.delete(f"/api/admin/questions/{question_id}")).status_code == 204
    assert (await client.delete(f"/api/admin/categories/{category_id}")).status_code == 204

    all_reviews = (await client.get("/api/admin/review-requests?status=all")).api_data()
    by_id = {row["id"]: row for row in all_reviews}
    assert by_id[edit_rv.api_data()["id"]]["target_question_id"] is None
    assert by_id[new_rv.api_data()["id"]]["suggested_category_id"] is None
