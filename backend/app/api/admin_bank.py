from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_admin
from app.db.session import get_db
from app.models.public_bank import PublicCategory, PublicQuestion
from app.models.review import ReviewRequest
from app.models.user import User
from app.services.propagation import on_public_question_deleted, on_public_question_updated

router = APIRouter(prefix="/api/admin", tags=["admin-bank"])


class AdminStatsResponse(BaseModel):
    categories: int
    questions: int
    users: int
    pending_reviews: int


@router.get("/stats", response_model=AdminStatsResponse)
async def get_admin_stats(
    _admin: Annotated[User, Depends(require_admin)], db: Annotated[AsyncSession, Depends(get_db)]
) -> AdminStatsResponse:
    categories = await db.scalar(select(func.count(PublicCategory.id))) or 0
    questions = await db.scalar(select(func.count(PublicQuestion.id))) or 0
    users = await db.scalar(select(func.count(User.id))) or 0
    pending_reviews = await db.scalar(select(func.count(ReviewRequest.id)).where(ReviewRequest.status == "pending")) or 0
    return AdminStatsResponse(
        categories=categories,
        questions=questions,
        users=users,
        pending_reviews=pending_reviews,
    )


class CategoryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)


class CategoryUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=255)


class CategoryResponse(BaseModel):
    id: int
    name: str
    sort_order: int

    model_config = ConfigDict(from_attributes=True)


class ReorderRequest(BaseModel):
    ids: list[int]


class QuestionCreate(BaseModel):
    category_id: int
    title: str = Field(min_length=1, max_length=500)
    answer_md: str


class QuestionUpdate(BaseModel):
    category_id: int
    title: str = Field(min_length=1, max_length=500)
    answer_md: str


class QuestionResponse(BaseModel):
    id: int
    category_id: int
    title: str
    answer_md: str
    sort_order: int
    version: int

    model_config = ConfigDict(from_attributes=True)


def duplicate_category_error() -> HTTPException:
    return HTTPException(status_code=409, detail="该分类名称已存在")


@router.get("/categories", response_model=list[CategoryResponse])
async def list_categories(
    _admin: Annotated[User, Depends(require_admin)], db: Annotated[AsyncSession, Depends(get_db)]
) -> list[PublicCategory]:
    rows = await db.scalars(select(PublicCategory).order_by(PublicCategory.sort_order, PublicCategory.id))
    return list(rows.all())


@router.post("/categories", response_model=CategoryResponse, status_code=status.HTTP_201_CREATED)
async def create_category(
    data: CategoryCreate, _admin: Annotated[User, Depends(require_admin)], db: Annotated[AsyncSession, Depends(get_db)]
) -> PublicCategory:
    if await db.scalar(select(PublicCategory.id).where(PublicCategory.name == data.name)) is not None:
        raise duplicate_category_error()
    order = await db.scalar(select(func.coalesce(func.max(PublicCategory.sort_order), -1) + 1))
    category = PublicCategory(name=data.name, sort_order=order or 0)
    db.add(category)
    await db.commit()
    await db.refresh(category)
    return category


@router.patch("/categories/{category_id}", response_model=CategoryResponse)
async def update_category(
    category_id: int, data: CategoryUpdate, _admin: Annotated[User, Depends(require_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PublicCategory:
    category = await db.get(PublicCategory, category_id)
    if category is None:
        raise HTTPException(404, "分类不存在")
    if await db.scalar(select(PublicCategory.id).where(PublicCategory.name == data.name, PublicCategory.id != category_id)) is not None:
        raise duplicate_category_error()
    category.name = data.name
    await db.commit()
    await db.refresh(category)
    return category


@router.delete("/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_category(
    category_id: int, _admin: Annotated[User, Depends(require_admin)], db: Annotated[AsyncSession, Depends(get_db)]
) -> None:
    category = await db.get(PublicCategory, category_id)
    if category is None:
        raise HTTPException(404, "分类不存在")
    if await db.scalar(select(PublicQuestion.id).where(PublicQuestion.category_id == category_id).limit(1)) is not None:
        raise HTTPException(409, "分类下仍有题目，请先移动或删除题目")
    await db.delete(category)
    await db.commit()


@router.put("/categories/reorder", response_model=list[CategoryResponse])
async def reorder_categories(
    data: ReorderRequest, _admin: Annotated[User, Depends(require_admin)], db: Annotated[AsyncSession, Depends(get_db)]
) -> list[PublicCategory]:
    if not data.ids:
        raise HTTPException(400, "排序列表不能为空")
    if len(data.ids) != len(set(data.ids)):
        raise HTTPException(400, "排序 ID 不能重复")
    rows = list((await db.scalars(select(PublicCategory).order_by(PublicCategory.sort_order, PublicCategory.id))).all())
    if len(data.ids) != len(rows) or {row.id for row in rows} != set(data.ids):
        raise HTTPException(400, "排序列表必须包含全部分类且不能有无效 ID")
    await db.execute(update(PublicCategory), [{"id": item_id, "sort_order": index} for index, item_id in enumerate(data.ids)])
    await db.commit()
    return list((await db.scalars(select(PublicCategory).order_by(PublicCategory.sort_order, PublicCategory.id))).all())


@router.get("/questions", response_model=list[QuestionResponse])
async def list_questions(
    _admin: Annotated[User, Depends(require_admin)], db: Annotated[AsyncSession, Depends(get_db)], category_id: int | None = None
) -> list[PublicQuestion]:
    query = select(PublicQuestion).order_by(PublicQuestion.sort_order, PublicQuestion.id)
    if category_id is not None:
        if await db.get(PublicCategory, category_id) is None:
            raise HTTPException(404, "分类不存在")
        query = query.where(PublicQuestion.category_id == category_id)
    return list((await db.scalars(query)).all())


@router.post("/questions", response_model=QuestionResponse, status_code=status.HTTP_201_CREATED)
async def create_question(
    data: QuestionCreate, _admin: Annotated[User, Depends(require_admin)], db: Annotated[AsyncSession, Depends(get_db)]
) -> PublicQuestion:
    if await db.get(PublicCategory, data.category_id) is None:
        raise HTTPException(404, "分类不存在")
    order = await db.scalar(select(func.coalesce(func.max(PublicQuestion.sort_order), -1) + 1).where(PublicQuestion.category_id == data.category_id))
    question = PublicQuestion(**data.model_dump(), sort_order=order or 0)
    db.add(question)
    await db.commit()
    await db.refresh(question)
    return question


@router.patch("/questions/{question_id}", response_model=QuestionResponse)
async def update_question(
    question_id: int, data: QuestionUpdate, _admin: Annotated[User, Depends(require_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PublicQuestion:
    question = await db.get(PublicQuestion, question_id)
    if question is None:
        raise HTTPException(404, "题目不存在")
    if await db.get(PublicCategory, data.category_id) is None:
        raise HTTPException(404, "分类不存在")
    old_title, old_answer, old_category = question.title, question.answer_md, question.category_id
    question.title = data.title
    question.answer_md = data.answer_md
    question.category_id = data.category_id
    if (old_title, old_answer, old_category) != (question.title, question.answer_md, question.category_id):
        if old_category != question.category_id:
            old_order = await db.scalar(
                select(func.coalesce(func.max(PublicQuestion.sort_order), -1) + 1)
                .where(PublicQuestion.category_id == question.category_id, PublicQuestion.id != question.id)
            )
            question.sort_order = old_order or 0
        await on_public_question_updated(db, question)
    await db.commit()
    await db.refresh(question)
    return question


@router.delete("/questions/{question_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_question(
    question_id: int, _admin: Annotated[User, Depends(require_admin)], db: Annotated[AsyncSession, Depends(get_db)]
) -> None:
    question = await db.get(PublicQuestion, question_id)
    if question is None:
        raise HTTPException(404, "题目不存在")
    await on_public_question_deleted(db, question)
    await db.commit()


@router.put("/questions/reorder", response_model=list[QuestionResponse])
async def reorder_questions(
    data: ReorderRequest, _admin: Annotated[User, Depends(require_admin)], db: Annotated[AsyncSession, Depends(get_db)],
    category_id: int,
) -> list[PublicQuestion]:
    if len(data.ids) != len(set(data.ids)):
        raise HTTPException(400, "排序 ID 不能重复")
    rows = list((await db.scalars(select(PublicQuestion).where(PublicQuestion.category_id == category_id).order_by(PublicQuestion.sort_order, PublicQuestion.id))).all())
    if len(data.ids) != len(rows) or {row.id for row in rows} != set(data.ids):
        raise HTTPException(400, "排序列表必须包含该分类的全部题目且不能有无效 ID")
    await db.execute(update(PublicQuestion), [{"id": item_id, "sort_order": index} for index, item_id in enumerate(data.ids)])
    await db.commit()
    return list((await db.scalars(select(PublicQuestion).where(PublicQuestion.category_id == category_id).order_by(PublicQuestion.sort_order, PublicQuestion.id))).all())
