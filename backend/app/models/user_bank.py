from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Identity, Index, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class UserCategory(Base):
    __tablename__ = "user_categories"
    __table_args__ = (Index("ix_user_categories_owner_sort", "owner_id", "sort_order"),)

    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")


class UserQuestion(Base):
    __tablename__ = "user_questions"
    __table_args__ = (
        CheckConstraint("mastery_status IN ('unfamiliar', 'fuzzy', 'mastered')", name="ck_user_questions_mastery"),
        Index("ix_user_questions_owner_cat_sort", "owner_id", "category_id", "sort_order"),
        Index("ix_user_questions_source_public", "source_public_id"),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    category_id: Mapped[int] = mapped_column(ForeignKey("user_categories.id"), nullable=False)
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    answer_md: Mapped[str] = mapped_column(Text, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    source_public_id: Mapped[int | None] = mapped_column(ForeignKey("public_questions.id", ondelete="SET NULL"), nullable=True)
    source_version: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_customized: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    mastery_status: Mapped[str] = mapped_column(String(20), nullable=False, default="unfamiliar", server_default="unfamiliar")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())


class StarredQuestion(Base):
    __tablename__ = "starred_questions"
    __table_args__ = (
        UniqueConstraint("owner_id", "user_question_id", name="uq_starred_owner_question"),
        Index("ix_starred_questions_owner_sort", "owner_id", "sort_order"),
    )

    id: Mapped[int] = mapped_column(Integer, Identity(), primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    user_question_id: Mapped[int] = mapped_column(ForeignKey("user_questions.id", ondelete="CASCADE"), nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
