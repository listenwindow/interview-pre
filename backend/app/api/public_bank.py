from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.public_bank import PublicCategory, PublicQuestion
from app.models.user import User

router = APIRouter(prefix="/api/public", tags=["public-bank"])


class CategoryResponse(BaseModel):
    id: int
    name: str
    sort_order: int


class QuestionBrief(BaseModel):
    id: int
    title: str
    sort_order: int


class QuestionDetail(QuestionBrief):
    answer_md: str
    category_id: int
    category_name: str


@router.get("/categories", response_model=list[CategoryResponse])
async def list_categories(
    _user: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]
) -> list[PublicCategory]:
    rows = await db.scalars(select(PublicCategory).order_by(PublicCategory.sort_order, PublicCategory.id))
    return list(rows.all())


@router.get("/categories/{category_id}/questions", response_model=list[QuestionBrief])
async def list_category_questions(
    category_id: int, _user: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]
) -> list[PublicQuestion]:
    if await db.get(PublicCategory, category_id) is None:
        raise HTTPException(404, "分类不存在")
    rows = await db.scalars(
        select(PublicQuestion).where(PublicQuestion.category_id == category_id).order_by(PublicQuestion.sort_order, PublicQuestion.id)
    )
    return list(rows.all())


@router.get("/questions/{question_id}", response_model=QuestionDetail)
async def get_public_question(
    question_id: int, _user: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]
) -> QuestionDetail:
    question = await db.get(PublicQuestion, question_id)
    if question is None:
        raise HTTPException(404, "题目不存在")
    category = await db.get(PublicCategory, question.category_id)
    if category is None:
        raise HTTPException(404, "分类不存在")
    return QuestionDetail(
        id=question.id, title=question.title, sort_order=question.sort_order, answer_md=question.answer_md,
        category_id=category.id, category_name=category.name,
    )
