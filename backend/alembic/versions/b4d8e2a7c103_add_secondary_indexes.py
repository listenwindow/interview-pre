"""add secondary indexes for query performance

Revision ID: b4d8e2a7c103
Revises: 9c2e7b4a1f8d
Create Date: 2026-11-25 17:15:00.000000

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = "b4d8e2a7c103"
down_revision: Union[str, Sequence[str], None] = "9c2e7b4a1f8d"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_index("ix_public_questions_category_sort", "public_questions", ["category_id", "sort_order"], unique=False)
    op.create_index("ix_user_categories_owner_sort", "user_categories", ["owner_id", "sort_order"], unique=False)
    op.create_index("ix_user_questions_owner_cat_sort", "user_questions", ["owner_id", "category_id", "sort_order"], unique=False)
    op.create_index("ix_user_questions_source_public", "user_questions", ["source_public_id"], unique=False)
    op.create_index("ix_starred_questions_owner_sort", "starred_questions", ["owner_id", "sort_order"], unique=False)
    op.create_index("ix_review_requests_status_created", "review_requests", ["status", "created_at"], unique=False)
    op.create_index("ix_review_requests_user_created", "review_requests", ["user_id", "created_at"], unique=False)
    op.create_index("ix_ai_messages_conv_created", "ai_messages", ["conversation_id", "created_at"], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index("ix_ai_messages_conv_created", table_name="ai_messages")
    op.drop_index("ix_review_requests_user_created", table_name="review_requests")
    op.drop_index("ix_review_requests_status_created", table_name="review_requests")
    op.drop_index("ix_starred_questions_owner_sort", table_name="starred_questions")
    op.drop_index("ix_user_questions_source_public", table_name="user_questions")
    op.drop_index("ix_user_questions_owner_cat_sort", table_name="user_questions")
    op.drop_index("ix_user_categories_owner_sort", table_name="user_categories")
    op.drop_index("ix_public_questions_category_sort", table_name="public_questions")
