from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.api import EnvelopeRoute
from app.db.session import get_db
from app.models.review import ReviewRequest
from app.models.user import User

router = APIRouter(route_class=EnvelopeRoute, prefix="/api/review-requests", tags=["review-requests"])


class ReviewCreate(BaseModel):
    type: str = Field(pattern="^(new_question|edit_question)$")
    target_question_id: int | None = None
    suggested_category_id: int | None = None
    proposed_title: str = Field(min_length=1, max_length=500)
    proposed_answer_md: str = Field(min_length=1)
    reason: str = Field(min_length=1)


class ReviewResponse(BaseModel):
    id: int
    type: str
    target_question_id: int | None
    suggested_category_id: int | None
    proposed_title: str
    proposed_answer_md: str
    reason: str
    status: str
    admin_note: str | None
    created_at: str
    reviewed_at: str | None

    @classmethod
    def from_model(cls, row: ReviewRequest) -> "ReviewResponse":
        return cls(
            id=row.id, type=row.type, target_question_id=row.target_question_id,
            suggested_category_id=row.suggested_category_id, proposed_title=row.proposed_title,
            proposed_answer_md=row.proposed_answer_md, reason=row.reason, status=row.status,
            admin_note=row.admin_note, created_at=row.created_at.isoformat(),
            reviewed_at=row.reviewed_at.isoformat() if row.reviewed_at else None,
        )


@router.post("", response_model=ReviewResponse, status_code=status.HTTP_201_CREATED)
async def create_review_request(
    data: ReviewCreate, user: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]
) -> ReviewResponse:
    if data.type == "new_question":
        if data.target_question_id is not None or data.suggested_category_id is None:
            raise HTTPException(422, "新题投稿需要分类，且不能指定目标公共题")
    else:
        if data.target_question_id is None or data.suggested_category_id is not None:
            raise HTTPException(422, "修改投稿需要目标公共题，且不能指定新题分类")

    from app.models.public_bank import PublicCategory, PublicQuestion
    if data.suggested_category_id is not None and await db.get(PublicCategory, data.suggested_category_id) is None:
        raise HTTPException(404, "公共分类不存在")
    if data.target_question_id is not None and await db.get(PublicQuestion, data.target_question_id) is None:
        raise HTTPException(404, "公共题目不存在")

    # 同一用户对同一公共题只允许一条 pending 的修改投稿；新题投稿按分类+标题去重。
    pending_query = select(ReviewRequest.id).where(
        ReviewRequest.user_id == user.id,
        ReviewRequest.status == "pending",
        ReviewRequest.type == data.type,
    )
    if data.type == "edit_question":
        pending_query = pending_query.where(ReviewRequest.target_question_id == data.target_question_id)
    else:
        pending_query = pending_query.where(
            ReviewRequest.suggested_category_id == data.suggested_category_id,
            ReviewRequest.proposed_title == data.proposed_title.strip(),
        )
    if await db.scalar(pending_query) is not None:
        raise HTTPException(409, "已有待审核的相同投稿")
    row = ReviewRequest(
        user_id=user.id, type=data.type, target_question_id=data.target_question_id,
        suggested_category_id=data.suggested_category_id, proposed_title=data.proposed_title.strip(),
        proposed_answer_md=data.proposed_answer_md.strip(), reason=data.reason.strip(), status="pending",
    )
    db.add(row)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(409, "投稿与现有待审核记录冲突") from exc
    await db.refresh(row)
    return ReviewResponse.from_model(row)


@router.get("/mine", response_model=list[ReviewResponse])
async def list_my_review_requests(
    user: Annotated[User, Depends(get_current_user)], db: Annotated[AsyncSession, Depends(get_db)]
) -> list[ReviewResponse]:
    rows = await db.scalars(select(ReviewRequest).where(ReviewRequest.user_id == user.id).order_by(ReviewRequest.created_at.desc()))
    return [ReviewResponse.from_model(row) for row in rows.all()]
