"""review fk set null, user_questions is_customized, users token_version

Revision ID: 9c2e7b4a1f8d
Revises: 3effa3ae4c3a
Create Date: 2026-11-25 16:55:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "9c2e7b4a1f8d"
down_revision: Union[str, Sequence[str], None] = "3effa3ae4c3a"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _replace_review_fk(column: str, referred_table: str, new_name: str, ondelete: str | None) -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    for fk in inspector.get_foreign_keys("review_requests"):
        if fk.get("constrained_columns") == [column] and fk.get("name"):
            op.drop_constraint(fk["name"], "review_requests", type_="foreignkey")
    op.create_foreign_key(
        new_name,
        "review_requests",
        referred_table,
        [column],
        ["id"],
        ondelete=ondelete,
    )


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column("users", sa.Column("token_version", sa.Integer(), server_default="1", nullable=False))
    op.add_column("user_questions", sa.Column("is_customized", sa.Boolean(), server_default="false", nullable=False))
    _replace_review_fk("target_question_id", "public_questions", "fk_review_requests_target_question_id", "SET NULL")
    _replace_review_fk("suggested_category_id", "public_categories", "fk_review_requests_suggested_category_id", "SET NULL")


def downgrade() -> None:
    """Downgrade schema."""
    _replace_review_fk("suggested_category_id", "public_categories", "review_requests_suggested_category_id_fkey", None)
    _replace_review_fk("target_question_id", "public_questions", "review_requests_target_question_id_fkey", None)
    op.drop_column("user_questions", "is_customized")
    op.drop_column("users", "token_version")
