from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_admin
from app.core.api import EnvelopeRoute
from app.db.session import get_db
from app.models.public_bank import PublicCategory, PublicQuestion
from app.models.review import ReviewRequest
from app.models.user import User
from app.services.propagation import on_public_question_updated

router = APIRouter(route_class=EnvelopeRoute, prefix="/api/admin/review-requests", tags=["admin-review-requests"])


class ReviewAdminResponse(BaseModel):
    id: int
    user_id: int
    username: str
    type: str
    target_question_id: int | None
    suggested_category_id: int | None
    proposed_title: str
    proposed_answer_md: str
    reason: str
    status: str
    reviewer_id: int | None
    admin_note: str | None
    created_at: str
    reviewed_at: str | None


class RejectRequest(BaseModel):
    admin_note: str


async def _find_pending(db: AsyncSession, review_id: int) -> ReviewRequest:
    row = await db.get(ReviewRequest, review_id)
    if row is None:
        raise HTTPException(404, "投稿不存在")
    if row.status != "pending":
        raise HTTPException(409, "该投稿已经处理")
    return row


@router.get("")
async def list_review_requests(
    _admin: Annotated[User, Depends(require_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
    status_filter: str = Query("pending", alias="status"),
) -> list[ReviewAdminResponse]:
    query = select(ReviewRequest, User.username).join(User, User.id == ReviewRequest.user_id)
    if status_filter != "all":
        if status_filter not in {"pending", "approved", "rejected"}:
            raise HTTPException(422, "status 仅支持 pending、approved、rejected 或 all")
        query = query.where(ReviewRequest.status == status_filter)
    rows = (await db.execute(query.order_by(ReviewRequest.created_at.desc()))).all()
    return [ReviewAdminResponse(
        id=review.id, user_id=review.user_id, username=username, type=review.type,
        target_question_id=review.target_question_id, suggested_category_id=review.suggested_category_id,
        proposed_title=review.proposed_title, proposed_answer_md=review.proposed_answer_md,
        reason=review.reason, status=review.status, reviewer_id=review.reviewer_id,
        admin_note=review.admin_note, created_at=review.created_at.isoformat(),
        reviewed_at=review.reviewed_at.isoformat() if review.reviewed_at else None,
    ) for review, username in rows]


@router.post("/{review_id}/approve", response_model=ReviewAdminResponse)
async def approve_review_request(
    review_id: int, admin: Annotated[User, Depends(require_admin)], db: Annotated[AsyncSession, Depends(get_db)]
) -> ReviewAdminResponse:
    row = await _find_pending(db, review_id)
    if row.type == "new_question":
        if row.suggested_category_id is None or await db.get(PublicCategory, row.suggested_category_id) is None:
            raise HTTPException(409, "投稿所属分类已不存在")
        order = await db.scalar(select(func.coalesce(func.max(PublicQuestion.sort_order), -1) + 1).where(PublicQuestion.category_id == row.suggested_category_id))
        db.add(PublicQuestion(category_id=row.suggested_category_id, title=row.proposed_title, answer_md=row.proposed_answer_md, sort_order=order or 0))
    elif row.type == "edit_question":
        if row.target_question_id is None:
            raise HTTPException(409, "修改投稿缺少目标题目")
        question = await db.get(PublicQuestion, row.target_question_id)
        if question is None:
            raise HTTPException(409, "投稿目标题目已不存在")
        question.title = row.proposed_title
        question.answer_md = row.proposed_answer_md
        await on_public_question_updated(db, question)
    else:
        raise HTTPException(409, "未知投稿类型")
    row.status = "approved"
    row.reviewer_id = admin.id
    row.reviewed_at = datetime.now(timezone.utc)
    row.admin_note = None
    await db.commit()
    await db.refresh(row)
    username = await db.scalar(select(User.username).where(User.id == row.user_id)) or ""
    return ReviewAdminResponse(
        id=row.id, user_id=row.user_id, username=username, type=row.type, target_question_id=row.target_question_id,
        suggested_category_id=row.suggested_category_id, proposed_title=row.proposed_title,
        proposed_answer_md=row.proposed_answer_md, reason=row.reason, status=row.status,
        reviewer_id=row.reviewer_id, admin_note=row.admin_note, created_at=row.created_at.isoformat(),
        reviewed_at=row.reviewed_at.isoformat() if row.reviewed_at else None,
    )


@router.post("/{review_id}/reject", response_model=ReviewAdminResponse)
async def reject_review_request(
    review_id: int, data: RejectRequest, admin: Annotated[User, Depends(require_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ReviewAdminResponse:
    note = data.admin_note.strip()
    if not note:
        raise HTTPException(422, "驳回时必须填写管理员备注")
    row = await _find_pending(db, review_id)
    row.status = "rejected"
    row.reviewer_id = admin.id
    row.admin_note = note
    row.reviewed_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(row)
    username = await db.scalar(select(User.username).where(User.id == row.user_id)) or ""
    return ReviewAdminResponse(
        id=row.id, user_id=row.user_id, username=username, type=row.type, target_question_id=row.target_question_id,
        suggested_category_id=row.suggested_category_id, proposed_title=row.proposed_title,
        proposed_answer_md=row.proposed_answer_md, reason=row.reason, status=row.status,
        reviewer_id=row.reviewer_id, admin_note=row.admin_note, created_at=row.created_at.isoformat(),
        reviewed_at=row.reviewed_at.isoformat() if row.reviewed_at else None,
    )
