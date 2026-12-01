import json
import logging
from collections.abc import AsyncIterator

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from openai import AsyncOpenAI
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.api import EnvelopeRoute
from app.core.config import settings
from app.db.session import SessionLocal, get_db
from app.models.ai import AiConversation, AiMessage
from app.models.user import User
from app.models.user_bank import UserQuestion

logger = logging.getLogger(__name__)
router = APIRouter(route_class=EnvelopeRoute, prefix="/api/ai", tags=["ai"])
MAX_HISTORY_MESSAGES = 20


class ChatRequest(BaseModel):
    user_question_id: int
    message: str = Field(min_length=1, max_length=20_000)


class MessageResponse(BaseModel):
    id: int
    role: str
    content: str
    created_at: str


def _build_history_messages(history: list[AiMessage]) -> list[dict[str, str]]:
    """裁剪历史上下文并清理因上次失败残留的未回复 user 消息，避免角色连续重复或超出上下文上限。"""
    cleaned: list[dict[str, str]] = []
    for row in history:
        if row.role == "user":
            if cleaned and cleaned[-1]["role"] == "user":
                cleaned[-1] = {"role": "user", "content": row.content}
            else:
                cleaned.append({"role": "user", "content": row.content})
        elif row.role == "assistant":
            if not cleaned or cleaned[-1]["role"] == "assistant":
                continue
            cleaned.append({"role": "assistant", "content": row.content})
    # 尾部若残留未获回复的 user 消息，在追加本次新问题前剔除，保证交替角色合法。
    if cleaned and cleaned[-1]["role"] == "user":
        cleaned.pop()
    if len(cleaned) > MAX_HISTORY_MESSAGES:
        cleaned = cleaned[-MAX_HISTORY_MESSAGES:]
        if cleaned and cleaned[0]["role"] == "assistant":
            cleaned = cleaned[1:]
    return cleaned


async def _owned_question(db: AsyncSession, user_id: int, question_id: int) -> UserQuestion:
    question = await db.scalar(select(UserQuestion).where(UserQuestion.id == question_id, UserQuestion.owner_id == user_id))
    if question is None:
        raise HTTPException(404, "题目不存在")
    return question


@router.get("/conversations/{user_question_id}/messages", response_model=list[MessageResponse])
async def get_messages(
    user_question_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[MessageResponse]:
    await _owned_question(db, user.id, user_question_id)
    conversation = await db.scalar(
        select(AiConversation).where(AiConversation.user_id == user.id, AiConversation.user_question_id == user_question_id)
    )
    if conversation is None:
        return []
    rows = await db.scalars(select(AiMessage).where(AiMessage.conversation_id == conversation.id).order_by(AiMessage.created_at, AiMessage.id))
    return [MessageResponse(id=row.id, role=row.role, content=row.content, created_at=row.created_at.isoformat()) for row in rows.all()]


@router.post("/chat")
async def chat(
    data: ChatRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> StreamingResponse:
    question = await _owned_question(db, user.id, data.user_question_id)
    if not settings.llm_base_url or not settings.llm_api_key or not settings.llm_model:
        raise HTTPException(503, "AI 服务尚未配置，请联系管理员")

    conversation = await db.scalar(
        select(AiConversation).where(AiConversation.user_id == user.id, AiConversation.user_question_id == question.id)
    )
    if conversation is None:
        conversation = AiConversation(user_id=user.id, user_question_id=question.id)
        db.add(conversation)
        await db.flush()
    history = list((await db.scalars(select(AiMessage).where(AiMessage.conversation_id == conversation.id).order_by(AiMessage.created_at, AiMessage.id))).all())
    db.add(AiMessage(conversation_id=conversation.id, role="user", content=data.message))
    await db.commit()
    conversation_id = conversation.id

    client = AsyncOpenAI(base_url=settings.llm_base_url, api_key=settings.llm_api_key, max_retries=0, timeout=120.0)
    messages = [
        {"role": "system", "content": f"你是面试题答疑助手。请结合题目给出准确、清晰的解释。\n题目：{question.title}\n参考答案：{question.answer_md}"},
        *_build_history_messages(history),
        {"role": "user", "content": data.message},
    ]

    async def event_stream() -> AsyncIterator[str]:
        assistant_text = ""
        try:
            stream = await client.chat.completions.create(model=settings.llm_model, messages=messages, stream=True)
            async for chunk in stream:
                if not chunk.choices:
                    continue
                delta = getattr(chunk.choices[0].delta, "content", None) or ""
                if delta:
                    assistant_text += delta
                    yield f"data: {json.dumps({'delta': delta}, ensure_ascii=False)}\n\n"
            # 请求级会话在响应返回后即关闭，流内落库必须使用独立会话。
            if assistant_text:
                async with SessionLocal() as session:
                    session.add(AiMessage(conversation_id=conversation_id, role="assistant", content=assistant_text))
                    await session.commit()
            yield "data: [DONE]\n\n"
        except Exception:
            logger.exception("AI 流式问答失败")
            yield f"data: {json.dumps({'error': 'AI 服务暂时不可用，请稍后重试'}, ensure_ascii=False)}\n\n"
        finally:
            await client.close()

    return StreamingResponse(event_stream(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
