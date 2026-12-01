import json
import uuid
from collections.abc import AsyncIterator
from types import SimpleNamespace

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


class FakeStream:
    def __init__(self, parts: list[str]) -> None:
        self.parts = parts

    def __aiter__(self):
        async def gen():
            for part in self.parts:
                yield SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content=part))])
        return gen()


class FakeClient:
    def __init__(self, parts: list[str]) -> None:
        self.parts = parts
        self.calls: list[dict] = []
        outer = self

        class Completions:
            async def create(self, **kwargs):
                outer.calls.append(kwargs)
                return FakeStream(outer.parts)

        self.chat = SimpleNamespace(completions=Completions())

    async def close(self) -> None:
        pass


@pytest_asyncio.fixture
async def ai_context() -> AsyncIterator[tuple[httpx.AsyncClient, async_sessionmaker[AsyncSession], str, str]]:
    test_engine = create_async_engine(settings.database_url, poolclass=NullPool)
    try:
        async with test_engine.connect() as connection:
            transaction = await connection.begin()
            sessions = async_sessionmaker(connection, expire_on_commit=False, join_transaction_mode="create_savepoint")
            suffix = uuid.uuid4().hex
            user_a, user_b = f"ai_a_{suffix}", f"ai_b_{suffix}"
            async with sessions() as db:
                db.add_all([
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
                    yield client, sessions, user_a, user_b
            finally:
                app.dependency_overrides.clear()
                await transaction.rollback()
    finally:
        await test_engine.dispose()


async def login(client: httpx.AsyncClient, username: str) -> None:
    assert (await client.post("/api/auth/login", json={"username": username, "password": "password"})).status_code == 200


async def make_question(client: httpx.AsyncClient) -> int:
    category = (await client.post("/api/my/categories", json={"name": "AI 分类"})).api_data()
    question = (await client.post("/api/my/questions", json={"category_id": category["id"], "title": "什么是索引？", "answer_md": "索引是加速查询的数据结构。"})).api_data()
    return question["id"]


def configure_fake_llm(monkeypatch, sessions, parts: list[str]) -> FakeClient:
    fake = FakeClient(parts)
    monkeypatch.setattr(settings, "llm_base_url", "http://fake-llm")
    monkeypatch.setattr(settings, "llm_api_key", "fake-key")
    monkeypatch.setattr(settings, "llm_model", "fake-model")
    monkeypatch.setattr("app.api.ai.AsyncOpenAI", lambda **kwargs: fake)
    monkeypatch.setattr("app.api.ai.SessionLocal", sessions)
    return fake


@pytest.mark.asyncio
async def test_ai_chat_sse_format_persistence_and_history(ai_context, monkeypatch) -> None:
    client, sessions, user_a, _ = ai_context
    await login(client, user_a)
    question_id = await make_question(client)
    fake = configure_fake_llm(monkeypatch, sessions, ["你好", "，世界"])

    response = await client.post("/api/ai/chat", json={"user_question_id": question_id, "message": "请解释"})
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    events = [line.removeprefix("data: ") for line in response.text.splitlines() if line.startswith("data: ")]
    assert json.loads(events[0]) == {"delta": "你好"}
    assert json.loads(events[1]) == {"delta": "，世界"}
    assert events[-1] == "[DONE]"

    messages = (await client.get(f"/api/ai/conversations/{question_id}/messages")).api_data()
    assert [(m["role"], m["content"]) for m in messages] == [("user", "请解释"), ("assistant", "你好，世界")]

    await client.post("/api/ai/chat", json={"user_question_id": question_id, "message": "再深入一点"})
    sent_messages = fake.calls[-1]["messages"]
    assert sent_messages[0]["role"] == "system" and "什么是索引？" in sent_messages[0]["content"]
    assert [(m["role"], m["content"]) for m in sent_messages[1:]] == [("user", "请解释"), ("assistant", "你好，世界"), ("user", "再深入一点")]
    assert len((await client.get(f"/api/ai/conversations/{question_id}/messages")).api_data()) == 4


@pytest.mark.asyncio
async def test_ai_chat_isolation_and_auth(ai_context, monkeypatch) -> None:
    client, sessions, user_a, user_b = ai_context
    await login(client, user_a)
    question_id = await make_question(client)
    configure_fake_llm(monkeypatch, sessions, ["ok"])

    client.cookies.clear()
    assert (await client.post("/api/ai/chat", json={"user_question_id": question_id, "message": "hi"})).status_code == 401
    assert (await client.get(f"/api/ai/conversations/{question_id}/messages")).status_code == 401
    await login(client, user_b)
    assert (await client.post("/api/ai/chat", json={"user_question_id": question_id, "message": "hi"})).status_code == 404
    assert (await client.get(f"/api/ai/conversations/{question_id}/messages")).status_code == 404


@pytest.mark.asyncio
async def test_ai_chat_unconfigured_returns_503(ai_context, monkeypatch) -> None:
    client, sessions, user_a, _ = ai_context
    await login(client, user_a)
    question_id = await make_question(client)
    monkeypatch.setattr(settings, "llm_base_url", "")
    monkeypatch.setattr(settings, "llm_api_key", "")
    monkeypatch.setattr(settings, "llm_model", "")
    response = await client.post("/api/ai/chat", json={"user_question_id": question_id, "message": "hi"})
    assert response.status_code == 503


@pytest.mark.asyncio
async def test_ai_chat_upstream_error_yields_error_event(ai_context, monkeypatch) -> None:
    client, sessions, user_a, _ = ai_context
    await login(client, user_a)
    question_id = await make_question(client)
    configure_fake_llm(monkeypatch, sessions, [])

    class BrokenClient(FakeClient):
        def __init__(self) -> None:
            super().__init__([])

            class Completions:
                async def create(self, **kwargs):
                    raise RuntimeError("upstream down")

            self.chat = SimpleNamespace(completions=Completions())

    monkeypatch.setattr("app.api.ai.AsyncOpenAI", lambda **kwargs: BrokenClient())
    response = await client.post("/api/ai/chat", json={"user_question_id": question_id, "message": "hi"})
    assert response.status_code == 200
    events = [line.removeprefix("data: ") for line in response.text.splitlines() if line.startswith("data: ")]
    assert "error" in json.loads(events[-1])
    messages = (await client.get(f"/api/ai/conversations/{question_id}/messages")).api_data()
    assert [(m["role"]) for m in messages] == ["user"]


@pytest.mark.asyncio
async def test_ai_chat_handles_empty_choices_and_sanitizes_history_window(ai_context, monkeypatch) -> None:
    client, sessions, user_a, _ = ai_context
    await login(client, user_a)
    question_id = await make_question(client)

    class StreamWithEmptyChoices:
        def __aiter__(self):
            async def gen():
                yield SimpleNamespace(choices=[])
                yield SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content=None))])
                yield SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content="稳定回复"))])
                yield SimpleNamespace(choices=[])
            return gen()

    calls: list[dict] = []

    class RobustFakeClient:
        def __init__(self) -> None:
            class Completions:
                async def create(self, **kwargs):
                    calls.append(kwargs)
                    return StreamWithEmptyChoices()
            self.chat = SimpleNamespace(completions=Completions())

        async def close(self) -> None:
            pass

    monkeypatch.setattr(settings, "llm_base_url", "http://fake-llm")
    monkeypatch.setattr(settings, "llm_api_key", "fake-key")
    monkeypatch.setattr(settings, "llm_model", "fake-model")
    monkeypatch.setattr("app.api.ai.AsyncOpenAI", lambda **kwargs: RobustFakeClient())
    monkeypatch.setattr("app.api.ai.SessionLocal", sessions)

    # 先写入 12 轮历史（24 条）+ 1 条上次失败残留的未回复 user 消息
    from app.models.ai import AiConversation, AiMessage
    from sqlalchemy import select

    async with sessions() as db:
        owner = await db.scalar(select(User).where(User.username == user_a))
        conv = AiConversation(user_id=owner.id, user_question_id=question_id)
        db.add(conv)
        await db.flush()
        for i in range(12):
            db.add(AiMessage(conversation_id=conv.id, role="user", content=f"q{i}"))
            db.add(AiMessage(conversation_id=conv.id, role="assistant", content=f"a{i}"))
        db.add(AiMessage(conversation_id=conv.id, role="user", content="orphan-failed-q"))
        await db.commit()

    response = await client.post("/api/ai/chat", json={"user_question_id": question_id, "message": "最新提问"})
    assert response.status_code == 200
    events = [line.removeprefix("data: ") for line in response.text.splitlines() if line.startswith("data: ")]
    assert json.loads(events[0]) == {"delta": "稳定回复"}
    assert events[-1] == "[DONE]"

    sent = calls[-1]["messages"]
    # 1 条 system + 最多 20 条裁剪历史 + 1 条最新 user = 22 条，且不包含尾部残留的 orphan-failed-q
    assert len(sent) == 22
    assert sent[1]["role"] == "user" and sent[1]["content"] == "q2"
    assert sent[-2]["role"] == "assistant" and sent[-2]["content"] == "a11"
    assert sent[-1] == {"role": "user", "content": "最新提问"}
