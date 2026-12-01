from typing import Annotated

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.api import EnvelopeRoute
from app.db.session import get_db
from app.models.public_bank import PublicCategory, PublicQuestion
from app.models.user import User
from app.models.user_bank import UserCategory, UserQuestion

router = APIRouter(route_class=EnvelopeRoute, prefix="/api", tags=["search"])


class PublicSearchHit(BaseModel):
    id: int
    title: str
    category_id: int
    category_name: str
    snippet: str


class MySearchHit(BaseModel):
    id: int
    title: str
    category_id: int
    category_name: str
    mastery_status: str
    source_public_id: int | None
    snippet: str


class SearchResponse(BaseModel):
    public: list[PublicSearchHit]
    mine: list[MySearchHit]


def _make_snippet(answer_md: str, keyword: str, max_len: int = 90) -> str:
    clean = " ".join(answer_md.split())
    if not clean:
        return ""
    idx = clean.lower().find(keyword.lower())
    if idx < 0:
        return clean[:max_len] + ("…" if len(clean) > max_len else "")
    start = max(0, idx - 24)
    end = min(len(clean), start + max_len)
    prefix = "…" if start > 0 else ""
    suffix = "…" if end < len(clean) else ""
    return f"{prefix}{clean[start:end]}{suffix}"


@router.get("/search", response_model=SearchResponse)
async def search_questions(
    user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    q: str = Query(..., min_length=1, max_length=200),
    limit: int = Query(20, ge=1, le=50),
) -> SearchResponse:
    keyword = q.strip()
    if not keyword:
        return SearchResponse(public=[], mine=[])
    pattern = f"%{keyword}%"

    public_rows = (
        await db.execute(
            select(PublicQuestion, PublicCategory.name)
            .join(PublicCategory, PublicCategory.id == PublicQuestion.category_id)
            .where(or_(PublicQuestion.title.ilike(pattern), PublicQuestion.answer_md.ilike(pattern)))
            .order_by(PublicQuestion.id.desc())
            .limit(limit)
        )
    ).all()

    mine_rows = (
        await db.execute(
            select(UserQuestion, UserCategory.name)
            .join(UserCategory, UserCategory.id == UserQuestion.category_id)
            .where(
                UserQuestion.owner_id == user.id,
                or_(UserQuestion.title.ilike(pattern), UserQuestion.answer_md.ilike(pattern)),
            )
            .order_by(UserQuestion.updated_at.desc(), UserQuestion.id.desc())
            .limit(limit)
        )
    ).all()

    return SearchResponse(
        public=[
            PublicSearchHit(
                id=question.id,
                title=question.title,
                category_id=question.category_id,
                category_name=category_name,
                snippet=_make_snippet(question.answer_md, keyword),
            )
            for question, category_name in public_rows
        ],
        mine=[
            MySearchHit(
                id=question.id,
                title=question.title,
                category_id=question.category_id,
                category_name=category_name,
                mastery_status=question.mastery_status,
                source_public_id=question.source_public_id,
                snippet=_make_snippet(question.answer_md, keyword),
            )
            for question, category_name in mine_rows
        ],
    )
