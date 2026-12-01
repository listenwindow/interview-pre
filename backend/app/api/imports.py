from __future__ import annotations

import asyncio
from difflib import SequenceMatcher
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_admin
from app.core.api import EnvelopeRoute
from app.db.session import get_db
from app.models.public_bank import PublicQuestion
from app.models.user import User
from app.schemas.imports import ParsePastedTextRequest, ParsePastedTextResponse, ParsedDraft
from app.services.import_jobs.jobs import commit_parsed_items
from app.services.import_jobs.llm_parser import LLMParserError, parse_all_pasted_text

router = APIRouter(route_class=EnvelopeRoute, prefix="/api/admin/imports", tags=["admin-imports"])
MAX_IMPORT_TEXT_CHARS = 200_000
DUPLICATE_TITLE_THRESHOLD = 0.85


class CommitImportRequest(BaseModel):
    items: list[ParsedDraft]


class CommitImportResponse(BaseModel):
    imported_count: int


class PreviewItem(BaseModel):
    category_name: str
    title: str
    answer_md: str
    is_deleted: bool = False
    possible_duplicate_of: int | None = None
    duplicate_title: str | None = None
    duplicate_score: float | None = None


class PreviewItemsResponse(BaseModel):
    items: list[PreviewItem]


@router.post("/parse", response_model=ParsePastedTextResponse)
async def parse_pasted_text(
    data: ParsePastedTextRequest,
    _admin: Annotated[User, Depends(require_admin)],
) -> ParsePastedTextResponse:
    """解析管理员粘贴的完整文本，返回仅存在于本次响应中的预览草稿。"""
    if not data.text.strip():
        raise HTTPException(422, "请先粘贴面试题文本")
    if len(data.text) > MAX_IMPORT_TEXT_CHARS:
        raise HTTPException(413, "粘贴内容超过 200000 字符，请分批提交")
    try:
        items = await parse_all_pasted_text(data.text)
    except LLMParserError as exc:
        raise HTTPException(502, str(exc)) from exc
    if not items:
        raise HTTPException(422, "没有从这段文字中识别出题目，请检查内容后重试")
    return ParsePastedTextResponse(items=items)


def _normalize_title(value: str) -> str:
    return "".join(value.casefold().split())


def _title_similarity(left: str, right: str) -> float:
    """忽略大小写和空白后计算相似度，提示可能重复的公共题。"""
    return SequenceMatcher(None, _normalize_title(left), _normalize_title(right)).ratio()


def _match_duplicates(drafts: list[ParsedDraft], existing: list[tuple[int, str]]) -> list[PreviewItem]:
    normalized_existing = [(question_id, title, _normalize_title(title)) for question_id, title in existing]
    result: list[PreviewItem] = []
    for draft in drafts:
        draft_norm = _normalize_title(draft.title)
        best_match: tuple[float, int, str] | None = None
        for question_id, title, existing_norm in normalized_existing:
            score = SequenceMatcher(None, draft_norm, existing_norm).ratio()
            if best_match is None or score > best_match[0]:
                best_match = (score, question_id, title)
        duplicate = best_match if best_match and best_match[0] >= DUPLICATE_TITLE_THRESHOLD else None
        result.append(PreviewItem(
            category_name=draft.category_name,
            title=draft.title,
            answer_md=draft.answer_md,
            is_deleted=draft.is_deleted,
            possible_duplicate_of=duplicate[1] if duplicate else None,
            duplicate_title=duplicate[2] if duplicate else None,
            duplicate_score=round(duplicate[0], 3) if duplicate else None,
        ))
    return result


@router.post("/preview", response_model=PreviewItemsResponse)
async def preview_items(
    data: CommitImportRequest,
    _admin: Annotated[User, Depends(require_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PreviewItemsResponse:
    """浏览器提交当前预览草稿后获得查重提示；服务端不保存草稿。"""
    if not data.items:
        raise HTTPException(422, "没有可预览的题目")
    if len(data.items) > 1000:
        raise HTTPException(422, "单次最多预览 1000 道题")
    rows = (await db.execute(select(PublicQuestion.id, PublicQuestion.title))).all()
    existing = [(question_id, title) for question_id, title in rows]
    result = await asyncio.to_thread(_match_duplicates, data.items, existing)
    return PreviewItemsResponse(items=result)


@router.post("/commit", response_model=CommitImportResponse)
async def commit_import(
    data: CommitImportRequest,
    _admin: Annotated[User, Depends(require_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CommitImportResponse:
    """管理员确认预览后才入公共题库；前端标记软删除的题目会跳过。"""
    active_items = [item for item in data.items if not item.is_deleted]
    if not active_items:
        raise HTTPException(422, "没有需要导入的有效题目")
    if len(active_items) > 1000:
        raise HTTPException(422, "单次最多确认 1000 道题")
    if any(not item.category_name.strip() or not item.title.strip() or not item.answer_md.strip() for item in active_items):
        raise HTTPException(422, "每道题都必须有分类、标题和答案")
    try:
        imported_count = await commit_parsed_items(db, active_items)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return CommitImportResponse(imported_count=imported_count)
