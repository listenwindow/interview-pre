from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.public_bank import PublicQuestion
from app.models.user_bank import UserQuestion


async def on_public_question_updated(db: AsyncSession, question: PublicQuestion) -> None:
    """公共题内容更新时，在同一事务中同步所有未被用户自定义修改过的个人副本。"""
    question.version += 1
    await db.execute(
        update(UserQuestion)
        .where(
            UserQuestion.source_public_id == question.id,
            UserQuestion.is_customized.is_(False),
        )
        .values(
            title=question.title,
            answer_md=question.answer_md,
            source_version=question.version,
        )
    )


async def on_public_question_deleted(db: AsyncSession, question: PublicQuestion) -> None:
    """公共题删除前清空副本来源；题目副本本身保留。"""
    await db.execute(
        update(UserQuestion)
        .where(UserQuestion.source_public_id == question.id)
        .values(source_public_id=None, source_version=None)
    )
    await db.delete(question)
