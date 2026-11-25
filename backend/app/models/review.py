from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Identity, Index, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class ReviewRequest(Base):
    __tablename__ = "review_requests"
    __table_args__ = (
        CheckConstraint("type IN ('new_question', 'edit_question')", name="ck_review_requests_type"),
        CheckConstraint("status IN ('pending', 'approved', 'rejected')", name="ck_review_requests_status"),
        Index("ix_review_requests_status_created", "status", "created_at"),
        Index("ix_review_requests_user_created", "user_id", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    type: Mapped[str] = mapped_column(String(20), nullable=False)
    target_question_id: Mapped[int | None] = mapped_column(ForeignKey("public_questions.id", ondelete="SET NULL"), nullable=True)
    suggested_category_id: Mapped[int | None] = mapped_column(ForeignKey("public_categories.id", ondelete="SET NULL"), nullable=True)
    proposed_title: Mapped[str] = mapped_column(String(500), nullable=False)
    proposed_answer_md: Mapped[str] = mapped_column(Text, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="pending", server_default="pending")
    reviewer_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    admin_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
