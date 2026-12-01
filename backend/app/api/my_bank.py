from collections import Counter
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.api import EnvelopeRoute
from app.db.session import get_db
from app.models.public_bank import PublicCategory, PublicQuestion
from app.models.user import User
from app.models.user_bank import UserCategory, UserQuestion

router = APIRouter(route_class=EnvelopeRoute, prefix="/api/my", tags=["my-bank"])


class CategoryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)


class CategoryUpdate(BaseModel):
    name: str = Field(min_length=1, max_length=255)


class CategoryResponse(BaseModel):
    id: int
    name: str
    sort_order: int
    name_exists: bool = False

    model_config = ConfigDict(from_attributes=True)


class QuestionCreate(BaseModel):
    category_id: int
    title: str = Field(min_length=1, max_length=500)
    answer_md: str


class QuestionUpdate(BaseModel):
    category_id: int
    title: str = Field(min_length=1, max_length=500)
    answer_md: str


class QuestionBrief(BaseModel):
    id: int
    category_id: int
    title: str
    sort_order: int
    source_public_id: int | None
    source_version: int | None
    is_customized: bool = False
    public_version: int | None = None
    mastery_status: str = "unfamiliar"

    model_config = ConfigDict(from_attributes=True)


class QuestionResponse(QuestionBrief):
    answer_md: str


class MasteryUpdate(BaseModel):
    mastery_status: str = Field(pattern="^(unfamiliar|fuzzy|mastered)$")


class ReorderRequest(BaseModel):
    ids: list[int]


class QuestionReorderRequest(BaseModel):
    category_id: int
    ids: list[int]


class ImportQuestionsRequest(BaseModel):
    public_question_ids: list[int] = Field(min_length=1)
    target_category_id: int | None = None


class ImportQuestionsResponse(BaseModel):
    imported: list[QuestionResponse]
    skipped_public_question_ids: list[int]
    target_category_id: int


def _not_found() -> HTTPException:
    return HTTPException(status_code=404, detail="资源不存在")


async def _owned_category(db: AsyncSession, user_id: int, category_id: int) -> UserCategory:
    category = await db.scalar(select(UserCategory).where(UserCategory.id == category_id, UserCategory.owner_id == user_id))
    if category is None:
        raise _not_found()
    return category


async def _owned_question(db: AsyncSession, user_id: int, question_id: int) -> UserQuestion:
    question = await db.scalar(select(UserQuestion).where(UserQuestion.id == question_id, UserQuestion.owner_id == user_id))
    if question is None:
        raise _not_found()
    return question


async def _fetch_public_versions(db: AsyncSession, questions: list[UserQuestion]) -> dict[int, int]:
    source_ids = {question.source_public_id for question in questions if question.source_public_id is not None}
    if not source_ids:
        return {}
    rows = await db.execute(select(PublicQuestion.id, PublicQuestion.version).where(PublicQuestion.id.in_(source_ids)))
    return {public_id: version for public_id, version in rows.all()}


async def _serialize_questions(db: AsyncSession, questions: list[UserQuestion]) -> list[QuestionResponse]:
    public_versions = await _fetch_public_versions(db, questions)
    return [
        QuestionResponse.model_validate(question).model_copy(
            update={
                "public_version": public_versions.get(question.source_public_id)
                if question.source_public_id is not None
                else None
            }
        )
        for question in questions
    ]


async def _serialize_question_briefs(db: AsyncSession, questions: list[UserQuestion]) -> list[QuestionBrief]:
    public_versions = await _fetch_public_versions(db, questions)
    return [
        QuestionBrief.model_validate(question).model_copy(
            update={
                "public_version": public_versions.get(question.source_public_id)
                if question.source_public_id is not None
                else None
            }
        )
        for question in questions
    ]


@router.get("/categories", response_model=list[CategoryResponse])
async def list_categories(
    user: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]
) -> list[CategoryResponse]:
    categories = list((await db.scalars(select(UserCategory).where(UserCategory.owner_id == user.id).order_by(UserCategory.sort_order, UserCategory.id))).all())
    name_counts = Counter(category.name for category in categories)
    return [
        CategoryResponse.model_validate(category).model_copy(update={"name_exists": name_counts[category.name] > 1})
        for category in categories
    ]


@router.post("/categories", response_model=CategoryResponse, status_code=status.HTTP_201_CREATED)
async def create_category(
    data: CategoryCreate, user: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]
) -> CategoryResponse:
    name = data.name.strip()
    if not name:
        raise HTTPException(422, "分类名称不能为空")
    order = await db.scalar(select(func.coalesce(func.max(UserCategory.sort_order), -1) + 1).where(UserCategory.owner_id == user.id))
    category = UserCategory(owner_id=user.id, name=name, sort_order=order if order is not None else 0)
    db.add(category)
    await db.commit()
    await db.refresh(category)
    duplicate = await db.scalar(select(func.count(UserCategory.id)).where(UserCategory.owner_id == user.id, UserCategory.name == name))
    return CategoryResponse.model_validate(category).model_copy(update={"name_exists": (duplicate or 0) > 1})


@router.patch("/categories/{category_id}", response_model=CategoryResponse)
async def update_category(
    category_id: int, data: CategoryUpdate, user: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]
) -> CategoryResponse:
    category = await _owned_category(db, user.id, category_id)
    name = data.name.strip()
    if not name:
        raise HTTPException(422, "分类名称不能为空")
    category.name = name
    await db.commit()
    await db.refresh(category)
    duplicate = await db.scalar(select(func.count(UserCategory.id)).where(UserCategory.owner_id == user.id, UserCategory.name == name))
    return CategoryResponse.model_validate(category).model_copy(update={"name_exists": (duplicate or 0) > 1})


@router.delete("/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_category(
    category_id: int, user: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]
) -> None:
    category = await _owned_category(db, user.id, category_id)
    has_questions = await db.scalar(select(UserQuestion.id).where(UserQuestion.owner_id == user.id, UserQuestion.category_id == category_id).limit(1))
    if has_questions is not None:
        raise HTTPException(409, "分类下仍有题目，请先移动或删除题目")
    await db.delete(category)
    await db.commit()


@router.get("/questions", response_model=list[QuestionBrief])
async def list_questions(
    user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    category_id: int | None = None,
    mastery_status: str | None = None,
) -> list[QuestionBrief]:
    query = select(UserQuestion).where(UserQuestion.owner_id == user.id).order_by(UserQuestion.sort_order, UserQuestion.id)
    if category_id is not None:
        await _owned_category(db, user.id, category_id)
        query = query.where(UserQuestion.category_id == category_id)
    if mastery_status is not None:
        if mastery_status == "unmastered":
            query = query.where(UserQuestion.mastery_status != "mastered")
        elif mastery_status in {"unfamiliar", "fuzzy", "mastered"}:
            query = query.where(UserQuestion.mastery_status == mastery_status)
        else:
            raise HTTPException(422, "mastery_status 仅支持 unfamiliar、fuzzy、mastered 或 unmastered")
    questions = list((await db.scalars(query)).all())
    return await _serialize_question_briefs(db, questions)


@router.get("/questions/{question_id}", response_model=QuestionResponse)
async def get_question(
    question_id: int, user: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]
) -> QuestionResponse:
    question = await _owned_question(db, user.id, question_id)
    return (await _serialize_questions(db, [question]))[0]


@router.patch("/questions/{question_id}/mastery", response_model=QuestionBrief)
async def update_question_mastery(
    question_id: int,
    data: MasteryUpdate,
    user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> QuestionBrief:
    question = await _owned_question(db, user.id, question_id)
    question.mastery_status = data.mastery_status
    await db.commit()
    await db.refresh(question)
    return (await _serialize_question_briefs(db, [question]))[0]


@router.post("/questions", response_model=QuestionResponse, status_code=status.HTTP_201_CREATED)
async def create_question(
    data: QuestionCreate, user: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]
) -> QuestionResponse:
    await _owned_category(db, user.id, data.category_id)
    order = await db.scalar(select(func.coalesce(func.max(UserQuestion.sort_order), -1) + 1).where(UserQuestion.owner_id == user.id, UserQuestion.category_id == data.category_id))
    question = UserQuestion(owner_id=user.id, category_id=data.category_id, title=data.title.strip(), answer_md=data.answer_md, sort_order=order if order is not None else 0)
    db.add(question)
    await db.commit()
    await db.refresh(question)
    return (await _serialize_questions(db, [question]))[0]


@router.patch("/questions/{question_id}", response_model=QuestionResponse)
async def update_question(
    question_id: int, data: QuestionUpdate, user: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]
) -> QuestionResponse:
    question = await _owned_question(db, user.id, question_id)
    await _owned_category(db, user.id, data.category_id)
    if question.category_id != data.category_id:
        order = await db.scalar(select(func.coalesce(func.max(UserQuestion.sort_order), -1) + 1).where(UserQuestion.owner_id == user.id, UserQuestion.category_id == data.category_id))
        question.sort_order = order if order is not None else 0
    new_title = data.title.strip()
    if question.source_public_id is not None and (new_title != question.title or data.answer_md != question.answer_md):
        question.is_customized = True
    question.category_id = data.category_id
    question.title = new_title
    question.answer_md = data.answer_md
    await db.commit()
    await db.refresh(question)
    return (await _serialize_questions(db, [question]))[0]


@router.post("/questions/{question_id}/sync", response_model=QuestionResponse)
async def sync_question_from_public(
    question_id: int, user: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]
) -> QuestionResponse:
    question = await _owned_question(db, user.id, question_id)
    if question.source_public_id is None:
        raise HTTPException(400, "该题目不是公共题库副本")
    public_question = await db.get(PublicQuestion, question.source_public_id)
    if public_question is None:
        raise HTTPException(404, "原公共题目已不存在")
    question.title = public_question.title
    question.answer_md = public_question.answer_md
    question.source_version = public_question.version
    question.is_customized = False
    await db.commit()
    await db.refresh(question)
    return (await _serialize_questions(db, [question]))[0]


@router.delete("/questions/{question_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_question(
    question_id: int, user: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]
) -> None:
    question = await _owned_question(db, user.id, question_id)
    await db.delete(question)
    await db.commit()


@router.put("/categories/reorder", response_model=list[CategoryResponse])
async def reorder_categories(
    data: ReorderRequest, user: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]
) -> list[CategoryResponse]:
    if len(data.ids) != len(set(data.ids)):
        raise HTTPException(400, "排序 ID 不能重复")
    rows = list((await db.scalars(select(UserCategory).where(UserCategory.owner_id == user.id))).all())
    if len(rows) != len(data.ids) or {row.id for row in rows} != set(data.ids):
        raise HTTPException(400, "排序列表必须包含当前用户的全部分类")
    await db.execute(update(UserCategory), [{"id": item_id, "sort_order": index} for index, item_id in enumerate(data.ids)])
    await db.commit()
    return await list_categories(user, db)


@router.put("/questions/reorder", response_model=list[QuestionBrief])
async def reorder_questions(
    data: QuestionReorderRequest, user: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]
) -> list[QuestionBrief]:
    category_id = data.category_id
    await _owned_category(db, user.id, category_id)
    if len(data.ids) != len(set(data.ids)):
        raise HTTPException(400, "排序 ID 不能重复")
    rows = list((await db.scalars(select(UserQuestion).where(UserQuestion.owner_id == user.id, UserQuestion.category_id == category_id))).all())
    if len(rows) != len(data.ids) or {row.id for row in rows} != set(data.ids):
        raise HTTPException(400, "排序列表必须包含该分类下当前用户的全部题目")
    await db.execute(update(UserQuestion), [{"id": item_id, "sort_order": index} for index, item_id in enumerate(data.ids)])
    await db.commit()
    questions = list((await db.scalars(select(UserQuestion).where(UserQuestion.owner_id == user.id, UserQuestion.category_id == category_id).order_by(UserQuestion.sort_order, UserQuestion.id))).all())
    return await _serialize_question_briefs(db, questions)


@router.post("/questions/import", response_model=ImportQuestionsResponse)
async def import_public_questions(
    data: ImportQuestionsRequest, user: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]
) -> ImportQuestionsResponse:
    ids = list(dict.fromkeys(data.public_question_ids))
    public_questions = list((await db.scalars(select(PublicQuestion).where(PublicQuestion.id.in_(ids)))).all())
    by_id = {question.id: question for question in public_questions}
    missing = [question_id for question_id in ids if question_id not in by_id]
    if missing:
        raise HTTPException(404, "部分公共题目不存在")

    if data.target_category_id is not None:
        target = await _owned_category(db, user.id, data.target_category_id)
    else:
        first_question = by_id[ids[0]]
        public_category = await db.get(PublicCategory, first_question.category_id)
        category_name = public_category.name if public_category else "导入题目"
        target = await db.scalar(select(UserCategory).where(UserCategory.owner_id == user.id, UserCategory.name == category_name))
        if target is None:
            order = await db.scalar(select(func.coalesce(func.max(UserCategory.sort_order), -1) + 1).where(UserCategory.owner_id == user.id))
            target = UserCategory(owner_id=user.id, name=category_name, sort_order=order if order is not None else 0)
            db.add(target)
            await db.flush()

    existing_source_ids = set((await db.scalars(select(UserQuestion.source_public_id).where(UserQuestion.owner_id == user.id, UserQuestion.source_public_id.in_(ids)))).all())
    skipped = [question_id for question_id in ids if question_id in existing_source_ids]
    candidates = [by_id[question_id] for question_id in ids if question_id not in existing_source_ids]
    order = await db.scalar(select(func.coalesce(func.max(UserQuestion.sort_order), -1) + 1).where(UserQuestion.owner_id == user.id, UserQuestion.category_id == target.id))
    next_order = order if order is not None else 0
    imported: list[UserQuestion] = []
    for public_question in candidates:
        copy = UserQuestion(
            owner_id=user.id,
            category_id=target.id,
            title=public_question.title,
            answer_md=public_question.answer_md,
            sort_order=next_order,
            source_public_id=public_question.id,
            source_version=public_question.version,
        )
        db.add(copy)
        imported.append(copy)
        next_order += 1
    await db.commit()
    for item in imported:
        await db.refresh(item)
    return ImportQuestionsResponse(
        imported=await _serialize_questions(db, imported),
        skipped_public_question_ids=skipped,
        target_category_id=target.id,
    )
