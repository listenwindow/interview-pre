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
from app.models.user_bank import StarredQuestion


@pytest_asyncio.fixture
async def my_context() -> AsyncIterator[tuple[httpx.AsyncClient, async_sessionmaker[AsyncSession], str, str, str]]:
    test_engine = create_async_engine(settings.database_url, poolclass=NullPool)
    try:
        async with test_engine.connect() as connection:
            transaction = await connection.begin()
            sessions = async_sessionmaker(connection, expire_on_commit=False, join_transaction_mode="create_savepoint")
            suffix = uuid.uuid4().hex
            admin_name, user_a, user_b = f"my_admin_{suffix}", f"my_a_{suffix}", f"my_b_{suffix}"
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
    result = await client.post("/api/auth/login", json={"username": username, "password": "password"})
    assert result.status_code == 200


@pytest.mark.asyncio
async def test_my_category_crud_and_duplicate_hint(my_context) -> None:
    client, _, _, user_a, _ = my_context
    await login(client, user_a)
    first = await client.post("/api/my/categories", json={"name": "Python"})
    assert first.status_code == 201 and first.api_data()["name_exists"] is False
    second = await client.post("/api/my/categories", json={"name": "Python"})
    assert second.status_code == 201 and second.api_data()["name_exists"] is True
    category_id = first.api_data()["id"]
    renamed = await client.patch(f"/api/my/categories/{category_id}", json={"name": "Python 基础"})
    assert renamed.status_code == 200 and renamed.api_data()["name"] == "Python 基础"
    assert (await client.delete(f"/api/my/categories/{category_id}")).status_code == 204
    assert (await client.delete(f"/api/my/categories/{category_id}")).status_code == 404


@pytest.mark.asyncio
async def test_my_bank_isolation_between_users(my_context) -> None:
    client, _, _, user_a, user_b = my_context
    await login(client, user_a)
    category = (await client.post("/api/my/categories", json={"name": "私有"})).api_data()
    question = (await client.post("/api/my/questions", json={"category_id": category["id"], "title": "A 的题", "answer_md": "答案"})).api_data()

    client.cookies.clear()
    await login(client, user_b)
    assert (await client.get("/api/my/categories")).api_data() == []
    assert (await client.get("/api/my/questions")).api_data() == []
    assert (await client.get(f"/api/my/questions?category_id={category['id']}")).status_code == 404
    assert (await client.patch(f"/api/my/categories/{category['id']}", json={"name": "篡改"})).status_code == 404
    assert (await client.delete(f"/api/my/categories/{category['id']}")).status_code == 404
    assert (await client.patch(f"/api/my/questions/{question['id']}", json={"category_id": category["id"], "title": "篡改", "answer_md": "x"})).status_code == 404
    assert (await client.delete(f"/api/my/questions/{question['id']}")).status_code == 404
    assert (await client.post("/api/starred", json={"user_question_id": question["id"]})).status_code == 404


@pytest.mark.asyncio
async def test_my_question_crud_move_and_nonempty_category_delete(my_context) -> None:
    client, _, _, user_a, _ = my_context
    await login(client, user_a)
    cat1 = (await client.post("/api/my/categories", json={"name": "分类一"})).api_data()
    cat2 = (await client.post("/api/my/categories", json={"name": "分类二"})).api_data()
    q1 = (await client.post("/api/my/questions", json={"category_id": cat1["id"], "title": "题一", "answer_md": "a"})).api_data()
    q2 = (await client.post("/api/my/questions", json={"category_id": cat1["id"], "title": "题二", "answer_md": "b"})).api_data()
    assert q2["sort_order"] == q1["sort_order"] + 1
    assert (await client.delete(f"/api/my/categories/{cat1['id']}")).status_code == 409

    moved = await client.patch(f"/api/my/questions/{q1['id']}", json={"category_id": cat2["id"], "title": "题一改", "answer_md": "a2"})
    assert moved.status_code == 200 and moved.api_data()["category_id"] == cat2["id"] and moved.api_data()["sort_order"] == 0
    assert (await client.get(f"/api/my/questions?category_id={cat1['id']}")).api_data()[0]["id"] == q2["id"]
    assert (await client.delete(f"/api/my/questions/{q2['id']}")).status_code == 204
    assert (await client.delete(f"/api/my/categories/{cat1['id']}")).status_code == 204


@pytest.mark.asyncio
async def test_my_reorder_persists(my_context) -> None:
    client, _, _, user_a, _ = my_context
    await login(client, user_a)
    cat1 = (await client.post("/api/my/categories", json={"name": "一"})).api_data()
    cat2 = (await client.post("/api/my/categories", json={"name": "二"})).api_data()
    reordered = await client.put("/api/my/categories/reorder", json={"ids": [cat2["id"], cat1["id"]]})
    assert reordered.status_code == 200
    assert [c["id"] for c in (await client.get("/api/my/categories")).api_data()] == [cat2["id"], cat1["id"]]
    assert (await client.put("/api/my/categories/reorder", json={"ids": [cat2["id"]]})).status_code == 400

    q1 = (await client.post("/api/my/questions", json={"category_id": cat1["id"], "title": "题一", "answer_md": "a"})).api_data()
    q2 = (await client.post("/api/my/questions", json={"category_id": cat1["id"], "title": "题二", "answer_md": "b"})).api_data()
    result = await client.put("/api/my/questions/reorder", json={"category_id": cat1["id"], "ids": [q2["id"], q1["id"]]})
    assert result.status_code == 200
    assert [q["id"] for q in (await client.get(f"/api/my/questions?category_id={cat1['id']}")).api_data()] == [q2["id"], q1["id"]]


@pytest.mark.asyncio
async def test_starred_idempotent_reorder_and_cascade(my_context) -> None:
    client, sessions, _, user_a, _ = my_context
    await login(client, user_a)
    category = (await client.post("/api/my/categories", json={"name": "收藏分类"})).api_data()
    q1 = (await client.post("/api/my/questions", json={"category_id": category["id"], "title": "题一", "answer_md": "a"})).api_data()
    q2 = (await client.post("/api/my/questions", json={"category_id": category["id"], "title": "题二", "answer_md": "b"})).api_data()

    star1 = await client.post("/api/starred", json={"user_question_id": q1["id"]})
    assert star1.status_code == 201 and star1.api_data()["category_name"] == "收藏分类"
    star2 = await client.post("/api/starred", json={"user_question_id": q2["id"]})
    again = await client.post("/api/starred", json={"user_question_id": q1["id"]})
    assert again.api_data()["id"] == star1.api_data()["id"]
    assert len((await client.get("/api/starred")).api_data()) == 2

    reordered = await client.put("/api/starred/reorder", json={"ids": [star2.api_data()["id"], star1.api_data()["id"]]})
    assert reordered.status_code == 200
    assert [s["user_question_id"] for s in (await client.get("/api/starred")).api_data()] == [q2["id"], q1["id"]]

    assert (await client.delete(f"/api/starred/{q2['id']}")).status_code == 204
    assert (await client.delete(f"/api/starred/{q2['id']}")).status_code == 404
    assert (await client.delete(f"/api/my/questions/{q1['id']}")).status_code == 204
    assert (await client.get("/api/starred")).api_data() == []
    async with sessions() as db:
        owner = await db.scalar(select(User).where(User.username == user_a))
        assert (await db.scalars(select(StarredQuestion).where(StarredQuestion.owner_id == owner.id))).all() == []


@pytest.mark.asyncio
async def test_import_public_questions_deep_copy_skip_and_propagation(my_context) -> None:
    client, _, admin_name, user_a, _ = my_context
    await login(client, admin_name)
    public_category = (await client.post("/api/admin/categories", json={"name": "公共分类"})).api_data()
    p1 = (await client.post("/api/admin/questions", json={"category_id": public_category["id"], "title": "公共题一", "answer_md": "答案一"})).api_data()
    p2 = (await client.post("/api/admin/questions", json={"category_id": public_category["id"], "title": "公共题二", "answer_md": "答案二"})).api_data()
    p3 = (await client.post("/api/admin/questions", json={"category_id": public_category["id"], "title": "公共题三", "answer_md": "答案三"})).api_data()

    client.cookies.clear()
    await login(client, user_a)
    imported = await client.post("/api/my/questions/import", json={"public_question_ids": [p1["id"], p2["id"]]})
    assert imported.status_code == 200
    body = imported.api_data()
    assert body["skipped_public_question_ids"] == []
    assert [q["title"] for q in body["imported"]] == ["公共题一", "公共题二"]
    assert body["imported"][0]["source_public_id"] == p1["id"] and body["imported"][0]["source_version"] == 1
    categories = (await client.get("/api/my/categories")).api_data()
    assert [c["name"] for c in categories] == ["公共分类"]
    target_id = body["target_category_id"]

    again = await client.post("/api/my/questions/import", json={"public_question_ids": [p1["id"], p2["id"]]})
    assert again.api_data()["imported"] == [] and again.api_data()["skipped_public_question_ids"] == [p1["id"], p2["id"]]
    assert (await client.post("/api/my/questions/import", json={"public_question_ids": [999999]})).status_code == 404

    own_category = (await client.post("/api/my/categories", json={"name": "自建"})).api_data()
    appended = await client.post("/api/my/questions/import", json={"public_question_ids": [p3["id"]], "target_category_id": own_category["id"]})
    assert appended.api_data()["imported"][0]["sort_order"] == 0
    assert appended.api_data()["target_category_id"] == own_category["id"]

    client.cookies.clear()
    await login(client, admin_name)
    edit = await client.patch(f"/api/admin/questions/{p1['id']}", json={"category_id": public_category["id"], "title": "公共题一改", "answer_md": "新答案"})
    assert edit.api_data()["version"] == 2
    client.cookies.clear()
    await login(client, user_a)
    copies = (await client.get(f"/api/my/questions?category_id={target_id}")).api_data()
    assert "answer_md" not in copies[0]
    assert copies[0]["title"] == "公共题一改" and copies[0]["source_version"] == 2
    detail = await client.get(f"/api/my/questions/{copies[0]['id']}")
    assert detail.status_code == 200 and detail.api_data()["answer_md"] == "新答案"


@pytest.mark.asyncio
async def test_customized_copy_is_not_overwritten_and_can_sync_manually(my_context) -> None:
    client, _, admin_name, user_a, user_b = my_context
    await login(client, admin_name)
    public_category = (await client.post("/api/admin/categories", json={"name": f"保护分类_{uuid.uuid4().hex[:8]}"})).api_data()
    p1 = (await client.post("/api/admin/questions", json={"category_id": public_category["id"], "title": "公共原题", "answer_md": "公共原答案"})).api_data()

    client.cookies.clear()
    await login(client, user_a)
    imported = (await client.post("/api/my/questions/import", json={"public_question_ids": [p1["id"]]})).api_data()
    copy_id = imported["imported"][0]["id"]
    category_id = imported["target_category_id"]
    assert imported["imported"][0]["is_customized"] is False
    assert imported["imported"][0]["public_version"] == 1

    # 用户编辑个人副本，自动标记为 is_customized=True
    edited = await client.patch(
        f"/api/my/questions/{copy_id}",
        json={"category_id": category_id, "title": "我的笔记标题", "answer_md": "我的个人笔记答案"},
    )
    assert edited.status_code == 200
    assert edited.api_data()["is_customized"] is True

    # 管理员更新公共题，用户的自定义副本不被静默覆盖，但能看到 public_version=2
    client.cookies.clear()
    await login(client, admin_name)
    updated_pub = await client.patch(
        f"/api/admin/questions/{p1['id']}",
        json={"category_id": public_category["id"], "title": "公共新标题v2", "answer_md": "公共新答案v2"},
    )
    assert updated_pub.status_code == 200 and updated_pub.api_data()["version"] == 2

    client.cookies.clear()
    await login(client, user_a)
    listed = (await client.get(f"/api/my/questions?category_id={category_id}")).api_data()
    assert "answer_md" not in listed[0]
    assert listed[0]["title"] == "我的笔记标题"
    assert listed[0]["is_customized"] is True
    assert listed[0]["source_version"] == 1
    assert listed[0]["public_version"] == 2
    detail = (await client.get(f"/api/my/questions/{copy_id}")).api_data()
    assert detail["answer_md"] == "我的个人笔记答案"

    # 校验跨用户单题详情隔离
    client.cookies.clear()
    await login(client, user_b)
    assert (await client.get(f"/api/my/questions/{copy_id}")).status_code == 404

    client.cookies.clear()
    await login(client, user_a)
    # 用户确认手动同步后，内容恢复为最新公共版本，is_customized 重置为 False
    synced = await client.post(f"/api/my/questions/{copy_id}/sync")
    assert synced.status_code == 200
    assert synced.api_data()["title"] == "公共新标题v2"
    assert synced.api_data()["answer_md"] == "公共新答案v2"
    assert synced.api_data()["source_version"] == 2
    assert synced.api_data()["is_customized"] is False


@pytest.mark.asyncio
async def test_mastery_status_and_global_search(my_context) -> None:
    client, _, admin_name, user_a, user_b = my_context
    await login(client, admin_name)
    pub_cat = (await client.post("/api/admin/categories", json={"name": f"搜索分类_{uuid.uuid4().hex[:6]}"})).api_data()
    pub_q = (await client.post(
        "/api/admin/questions",
        json={"category_id": pub_cat["id"], "title": "TCP 与 UDP 区别_uniq918", "answer_md": "面向连接 vs 无连接"},
    )).api_data()

    client.cookies.clear()
    await login(client, user_a)
    my_cat = (await client.post("/api/my/categories", json={"name": "网络笔记"})).api_data()
    q1 = (await client.post("/api/my/questions", json={"category_id": my_cat["id"], "title": "三次握手_uniq918", "answer_md": "SYN ACK"})).api_data()
    q2 = (await client.post("/api/my/questions", json={"category_id": my_cat["id"], "title": "四次挥手_uniq918", "answer_md": "FIN ACK"})).api_data()
    assert q1["mastery_status"] == "unfamiliar"

    # 更新掌握状态并按掌握状态筛选
    updated = await client.patch(f"/api/my/questions/{q1['id']}/mastery", json={"mastery_status": "mastered"})
    assert updated.status_code == 200 and updated.api_data()["mastery_status"] == "mastered"
    fuzzy = await client.patch(f"/api/my/questions/{q2['id']}/mastery", json={"mastery_status": "fuzzy"})
    assert fuzzy.status_code == 200 and fuzzy.api_data()["mastery_status"] == "fuzzy"
    assert (await client.patch(f"/api/my/questions/{q1['id']}/mastery", json={"mastery_status": "invalid"})).status_code == 422

    unmastered = (await client.get(f"/api/my/questions?category_id={my_cat['id']}&mastery_status=unmastered")).api_data()
    assert [item["id"] for item in unmastered] == [q2["id"]]
    mastered = (await client.get(f"/api/my/questions?category_id={my_cat['id']}&mastery_status=mastered")).api_data()
    assert [item["id"] for item in mastered] == [q1["id"]]

    # 全局关键词搜索同时命中公共题与当前用户个人题，且不泄露其他用户私有题
    res_a = (await client.get("/api/search?q=uniq918")).api_data()
    assert any(item["id"] == pub_q["id"] for item in res_a["public"])
    assert {item["id"] for item in res_a["mine"]} == {q1["id"], q2["id"]}

    client.cookies.clear()
    await login(client, user_b)
    res_b = (await client.get("/api/search?q=uniq918")).api_data()
    assert any(item["id"] == pub_q["id"] for item in res_b["public"])
    assert res_b["mine"] == []
