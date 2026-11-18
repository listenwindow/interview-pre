from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.public_bank import PublicCategory, PublicQuestion
from app.schemas.imports import ParsedDraft


async def commit_parsed_items(db: AsyncSession, items: list[ParsedDraft]) -> int:
    """管理员确认预览后，复用或创建分类并批量写入公共题目。"""
    if not items:
        raise ValueError("没有可入库的题目")

    categories = list((await db.scalars(select(PublicCategory))).all())
    categories_by_name = {category.name: category for category in categories}
    category_order_result = await db.scalar(select(func.coalesce(func.max(PublicCategory.sort_order), -1) + 1))
    category_order = category_order_result if category_order_result is not None else 0

    for item in items:
        name = item.category_name.strip() or "未分类"
        if name not in categories_by_name:
            category = PublicCategory(name=name, sort_order=category_order)
            db.add(category)
            await db.flush()
            categories_by_name[name] = category
            category_order += 1

    order_rows = await db.execute(
        select(PublicQuestion.category_id, func.max(PublicQuestion.sort_order)).group_by(PublicQuestion.category_id)
    )
    next_orders = {category_id: (max_order if max_order is not None else -1) + 1 for category_id, max_order in order_rows.all()}

    for item in items:
        category = categories_by_name[item.category_name.strip() or "未分类"]
        next_order = next_orders.get(category.id, 0)
        db.add(
            PublicQuestion(
                category_id=category.id,
                title=item.title.strip(),
                answer_md=item.answer_md.strip(),
                sort_order=next_order,
            )
        )
        next_orders[category.id] = next_order + 1

    await db.commit()
    return len(items)
