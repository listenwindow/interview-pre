import uuid
from collections.abc import AsyncIterator

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import settings
from app.core.security import hash_password
from app.db.session import get_db
from app.main import app
from app.models.public_bank import PublicCategory, PublicQuestion
from app.models.user import User
from app.schemas.imports import ParsedDraft
from app.services.import_jobs.llm_parser import LLMParserError, _parse_json_items


@pytest_asyncio.fixture
async def import_context() -> AsyncIterator[tuple[httpx.AsyncClient, async_sessionmaker[AsyncSession], str, str]]:
    test_engine = create_async_engine(settings.database_url, poolclass=NullPool)
    try:
        async with test_engine.connect() as connection:
            transaction = await connection.begin()
            sessions = async_sessionmaker(connection, expire_on_commit=False, join_transaction_mode="create_savepoint")
            suffix = uuid.uuid4().hex
            username, regular_name = f"import_admin_{suffix}", f"import_user_{suffix}"
            async with sessions() as db:
                db.add_all([
                    User(username=username, password_hash=hash_password("password"), role="admin"),
                    User(username=regular_name, password_hash=hash_password("password"), role="user"),
                ])
                await db.commit()

            async def override_db() -> AsyncIterator[AsyncSession]:
                async with sessions() as db:
                    yield db

            app.dependency_overrides[get_db] = override_db
            try:
                async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver") as client:
                    login = await client.post("/api/auth/login", json={"username": username, "password": "password"})
                    assert login.status_code == 200
                    yield client, sessions, username, regular_name
            finally:
                app.dependency_overrides.clear()
                await transaction.rollback()
    finally:
        await test_engine.dispose()


def test_parser_validates_json_array_and_rejects_bad_result() -> None:
    parsed = _parse_json_items('[{"category_name":"数据库","title":"索引","answer_md":"答案"}]')
    assert parsed == [ParsedDraft(category_name="数据库", title="索引", answer_md="答案", is_deleted=False)]
    with pytest.raises(LLMParserError):
        _parse_json_items("模型没返回 JSON")
    with pytest.raises(LLMParserError):
        _parse_json_items('[{"category_name":"数据库","title":"","answer_md":"答案"}]')


@pytest.mark.asyncio
async def test_parse_endpoint_returns_preview_without_writing_to_bank(import_context, monkeypatch) -> None:
    from app.api import imports as imports_api

    async def mock_parse(text: str) -> list[ParsedDraft]:
        assert text == "用户粘贴的完整文本"
        return [ParsedDraft(category_name="数据库", title="索引", answer_md="索引答案")]

    monkeypatch.setattr(imports_api, "parse_all_pasted_text", mock_parse)
    client, sessions, _, _ = import_context
    response = await client.post("/api/admin/imports/parse", json={"text": "用户粘贴的完整文本"})
    assert response.status_code == 200
    assert response.api_data()["items"] == [{"category_name": "数据库", "title": "索引", "answer_md": "索引答案", "is_deleted": False}]
    async with sessions() as db:
        assert await db.scalar(select(PublicQuestion.id)) is None
        assert await db.scalar(select(PublicCategory.id)) is None


@pytest.mark.asyncio
async def test_parse_endpoint_returns_clear_error_when_model_is_unavailable(import_context, monkeypatch) -> None:
    from app.api import imports as imports_api

    async def unavailable(text: str) -> list[ParsedDraft]:
        raise LLMParserError("尚未配置 LLM")

    monkeypatch.setattr(imports_api, "parse_all_pasted_text", unavailable)
    client, _, _, _ = import_context
    response = await client.post("/api/admin/imports/parse", json={"text": "待解析文本"})
    assert response.status_code == 502
    assert response.api_payload()["message"] == "尚未配置 LLM"


@pytest.mark.asyncio
async def test_confirm_import_creates_categories_and_appends_to_existing_category(import_context) -> None:
    client, sessions, _, _ = import_context
    async with sessions() as db:
        category = PublicCategory(name="数据库", sort_order=0)
        db.add(category)
        await db.flush()
        db.add(PublicQuestion(category_id=category.id, title="已有题", answer_md="已有答案", sort_order=7))
        await db.commit()

    items = [
        {"category_name": "数据库", "title": "索引一", "answer_md": "答案一"},
        {"category_name": "算法", "title": "排序", "answer_md": "排序答案"},
        {"category_name": "数据库", "title": "索引二", "answer_md": "答案二"},
    ]
    response = await client.post("/api/admin/imports/commit", json={"items": items})
    assert response.status_code == 200
    assert response.api_data() == {"imported_count": 3}
    async with sessions() as db:
        categories = list((await db.scalars(select(PublicCategory).order_by(PublicCategory.sort_order))).all())
        assert [category.name for category in categories] == ["数据库", "算法"]
        questions = list((await db.scalars(select(PublicQuestion).order_by(PublicQuestion.id))).all())
        assert [(question.title, question.category_id, question.sort_order) for question in questions] == [
            ("已有题", categories[0].id, 7),
            ("索引一", categories[0].id, 8),
            ("排序", categories[1].id, 0),
            ("索引二", categories[0].id, 9),
        ]


@pytest.mark.asyncio
async def test_import_endpoints_require_admin_and_reject_empty_content(import_context, monkeypatch) -> None:
    from app.api import imports as imports_api

    async def no_items(text: str) -> list[ParsedDraft]:
        return []

    monkeypatch.setattr(imports_api, "parse_all_pasted_text", no_items)
    client, _, admin_name, user_name = import_context
    client.cookies.clear()
    assert (await client.post("/api/admin/imports/parse", json={"text": "待解析文本"})).status_code == 401
    await client.post("/api/auth/login", json={"username": user_name, "password": "password"})
    assert (await client.post("/api/admin/imports/parse", json={"text": "待解析文本"})).status_code == 403
    client.cookies.clear()
    await client.post("/api/auth/login", json={"username": admin_name, "password": "password"})
    assert (await client.post("/api/admin/imports/parse", json={"text": "   "})).status_code == 422
    assert (await client.post("/api/admin/imports/parse", json={"text": "无题目"})).status_code == 422


@pytest.mark.asyncio
async def test_import_commit_rejects_empty_answers(import_context) -> None:
    client, _, _, _ = import_context
    response = await client.post(
        "/api/admin/imports/commit",
        json={"items": [{"category_name": "数据库", "title": "索引", "answer_md": "  "}]},
    )
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_preview_returns_similar_public_question_hint_without_writing(import_context) -> None:
    client, sessions, _, _ = import_context
    async with sessions() as db:
        category = PublicCategory(name="数据库", sort_order=0)
        db.add(category)
        await db.flush()
        db.add(PublicQuestion(category_id=category.id, title="数据库索引是什么？", answer_md="已有", sort_order=0))
        await db.commit()
        question_id = await db.scalar(select(PublicQuestion.id).where(PublicQuestion.title == "数据库索引是什么？"))
        before_count = await db.scalar(select(func.count(PublicQuestion.id)))

    response = await client.post(
        "/api/admin/imports/preview",
        json={"items": [{"category_name": "数据库", "title": "数据库索引是什么", "answer_md": "新答案"}]},
    )
    assert response.status_code == 200
    item = response.api_data()["items"][0]
    assert item["possible_duplicate_of"] == question_id
    assert item["duplicate_title"] == "数据库索引是什么？"
    assert item["duplicate_score"] >= 0.85
    async with sessions() as db:
        assert await db.scalar(select(func.count(PublicQuestion.id))) == before_count


@pytest.mark.asyncio
async def test_commit_skips_soft_deleted_drafts_and_rejects_all_deleted(import_context) -> None:
    client, sessions, _, _ = import_context
    response = await client.post(
        "/api/admin/imports/commit",
        json={"items": [
            {"category_name": "数据库", "title": "保留题", "answer_md": "答案", "is_deleted": False},
            {"category_name": "数据库", "title": "删除题", "answer_md": "答案", "is_deleted": True},
        ]},
    )
    assert response.status_code == 200 and response.api_data() == {"imported_count": 1}
    async with sessions() as db:
        titles = list((await db.scalars(select(PublicQuestion.title))).all())
        assert titles == ["保留题"]
    all_deleted = await client.post(
        "/api/admin/imports/commit",
        json={"items": [{"category_name": "数据库", "title": "删除题", "answer_md": "答案", "is_deleted": True}]},
    )
    assert all_deleted.status_code == 422


@pytest.mark.asyncio
async def test_parse_all_pasted_text_chunks_large_input_and_clamps_long_fields(monkeypatch) -> None:
    import json
    from types import SimpleNamespace
    from app.services.import_jobs import llm_parser

    calls: list[str] = []

    class FakeChunkClient:
        def __init__(self, **kwargs) -> None:
            class Completions:
                async def create(self, **req):
                    chunk_text = req["messages"][1]["content"]
                    calls.append(chunk_text)
                    idx = len(calls)
                    payload = [
                        {
                            "category_name": "分类" * 200,
                            "title": f"题{idx}_" + ("很长标题" * 200),
                            "answer_md": f"答案{idx}",
                        }
                    ]
                    return SimpleNamespace(
                        choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(payload, ensure_ascii=False)))]
                    )
            self.chat = SimpleNamespace(completions=Completions())

        async def close(self) -> None:
            pass

    monkeypatch.setattr(settings, "llm_base_url", "http://fake-llm")
    monkeypatch.setattr(settings, "llm_api_key", "fake-key")
    monkeypatch.setattr(settings, "llm_model", "fake-model")
    monkeypatch.setattr(llm_parser, "AsyncOpenAI", FakeChunkClient)

    big_text = "\n\n".join(f"Q: 问题{i}\nA: " + ("内容" * 800) for i in range(6))
    items = await llm_parser.parse_all_pasted_text(big_text)
    assert len(calls) >= 2
    assert len(items) == len(calls)
    assert all(len(item.category_name) <= 255 and len(item.title) <= 500 for item in items)
