from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.api import EnvelopeRoute
from app.db.session import get_db
from app.models.user import User
from app.models.user_bank import StarredQuestion, UserCategory, UserQuestion

router = APIRouter(route_class=EnvelopeRoute, prefix="/api/starred", tags=["starred"])


class StarCreate(BaseModel):
    user_question_id: int


class StarReorderRequest(BaseModel):
    ids: list[int]


class StarResponse(BaseModel):
    id: int
    user_question_id: int
    title: str
    answer_md: str
    category_id: int
    category_name: str
    sort_order: int
    source_public_id: int | None
    source_version: int | None
    mastery_status: str = "unfamiliar"


async def _list_stars(db: AsyncSession, user_id: int) -> list[StarResponse]:
    rows = (
        await db.execute(
            select(StarredQuestion, UserQuestion, UserCategory.name)
            .join(UserQuestion, UserQuestion.id == StarredQuestion.user_question_id)
            .join(UserCategory, UserCategory.id == UserQuestion.category_id)
            .where(StarredQuestion.owner_id == user_id)
            .order_by(StarredQuestion.sort_order, StarredQuestion.id)
        )
    ).all()
    return [
        StarResponse(
            id=star.id,
            user_question_id=question.id,
            title=question.title,
            answer_md=question.answer_md,
            category_id=question.category_id,
            category_name=category_name,
            sort_order=star.sort_order,
            source_public_id=question.source_public_id,
            source_version=question.source_version,
            mastery_status=question.mastery_status,
        )
        for star, question, category_name in rows
    ]


@router.get("", response_model=list[StarResponse])
async def list_starred(
    user: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]
) -> list[StarResponse]:
    return await _list_stars(db, user.id)


@router.post("", response_model=StarResponse, status_code=status.HTTP_201_CREATED)
async def add_star(
    data: StarCreate, user: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]
) -> StarResponse:
    question = await db.scalar(
        select(UserQuestion).where(UserQuestion.id == data.user_question_id, UserQuestion.owner_id == user.id)
    )
    if question is None:
        raise HTTPException(404, "题目不存在")
    existing = await db.scalar(
        select(StarredQuestion).where(StarredQuestion.owner_id == user.id, StarredQuestion.user_question_id == question.id)
    )
    if existing is None:
        order = await db.scalar(
            select(func.coalesce(func.max(StarredQuestion.sort_order), -1) + 1).where(StarredQuestion.owner_id == user.id)
        )
        db.add(StarredQuestion(owner_id=user.id, user_question_id=question.id, sort_order=order if order is not None else 0))
        await db.commit()
    stars = await _list_stars(db, user.id)
    return next(star for star in stars if star.user_question_id == question.id)


@router.delete("/{user_question_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_star(
    user_question_id: int, user: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]
) -> None:
    star = await db.scalar(
        select(StarredQuestion).where(StarredQuestion.owner_id == user.id, StarredQuestion.user_question_id == user_question_id)
    )
    if star is None:
        raise HTTPException(404, "收藏不存在")
    await db.delete(star)
    await db.commit()


@router.put("/reorder", response_model=list[StarResponse])
async def reorder_starred(
    data: StarReorderRequest, user: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]
) -> list[StarResponse]:
    if len(data.ids) != len(set(data.ids)):
        raise HTTPException(400, "排序 ID 不能重复")
    rows = list((await db.scalars(select(StarredQuestion).where(StarredQuestion.owner_id == user.id))).all())
    if len(rows) != len(data.ids) or {row.id for row in rows} != set(data.ids):
        raise HTTPException(400, "排序列表必须包含当前用户的全部收藏")
    await db.execute(update(StarredQuestion), [{"id": item_id, "sort_order": index} for index, item_id in enumerate(data.ids)])
    await db.commit()
    return await _list_stars(db, user.id)
