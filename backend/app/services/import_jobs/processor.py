import logging
from collections.abc import Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.import_job import ImportChunk, ImportDraftItem, ImportJob
from app.services.import_jobs.heuristic import parse_questions
from app.services.import_jobs.llm_parser import parse_chunk_with_llm

logger = logging.getLogger(__name__)


async def _process_chunk(db: AsyncSession, job: ImportJob, chunk: ImportChunk) -> None:
    """解析一个块并记录草稿；单块失败只影响这个块。"""
    chunk_id = chunk.id
    try:
        drafts = parse_questions(chunk.raw_text)
        if not drafts:
            drafts = [
                item.model_dump() if hasattr(item, "model_dump") else item
                for item in await parse_chunk_with_llm(chunk.raw_text)
            ]
    except Exception as exc:
        logger.exception("导入任务 %s 的文本块 %s 解析失败", job.id, chunk.chunk_index)
        chunk.status = "failed"
        chunk.error = str(exc)[:2000]
        await db.commit()
        job.status = "failed"
        await db.commit()
        return

    try:
        # 重试前先删除该块的旧草稿，再写入本次完整结果。
        await db.execute(
            ImportDraftItem.__table__.delete().where(
                ImportDraftItem.job_id == job.id, ImportDraftItem.chunk_index == chunk.chunk_index
            )
        )
        for draft in drafts:
            db.add(ImportDraftItem(job_id=job.id, chunk_index=chunk.chunk_index, **draft))
        chunk.status = "done"
        chunk.error = None
        await db.commit()
    except Exception as exc:
        await db.rollback()
        chunk = await db.get(ImportChunk, chunk_id)
        if chunk is None:
            return
        logger.exception("导入任务 %s 的文本块 %s 草稿保存失败", job.id, chunk.chunk_index)
        chunk.status = "failed"
        chunk.error = str(exc)[:2000]
        await db.commit()


async def process_pending_chunks(db: AsyncSession, job_id: int) -> None:
    """按块序处理待处理文本，并刷新整个任务的状态和进度。"""
    job = await db.get(ImportJob, job_id)
    if job is None:
        return
    chunks: Sequence[ImportChunk] = list(
        (await db.scalars(select(ImportChunk).where(ImportChunk.job_id == job_id).order_by(ImportChunk.chunk_index))).all()
    )
    for chunk in chunks:
        if chunk.status == "pending":
            await _process_chunk(db, job, chunk)
    job = await db.get(ImportJob, job_id)
    if job is not None:
        await _refresh_job_state(db, job)


async def retry_failed_chunks(db: AsyncSession, job_id: int) -> None:
    """只重置失败块为待处理，实际解析由调用方的后台任务执行。"""
    job = await db.get(ImportJob, job_id)
    if job is None:
        return
    await db.execute(
        ImportChunk.__table__.update()
        .where(ImportChunk.job_id == job_id, ImportChunk.status == "failed")
        .values(status="pending", error=None)
    )
    job.status = "parsing"
    await db.commit()


async def _refresh_job_state(db: AsyncSession, job: ImportJob) -> None:
    # 直接从数据库统计块状态，避免后台任务里的 ORM 对象缓存导致任务状态落后。
    result = await db.scalars(select(ImportChunk.status).where(ImportChunk.job_id == job.id))
    statuses = list(result.all())
    job.total_chunks = len(statuses)
    job.done_chunks = sum(state == "done" for state in statuses)
    if any(state == "failed" for state in statuses):
        job.status = "failed"
    elif statuses and all(state == "done" for state in statuses):
        job.status = "ready"
    else:
        job.status = "parsing"
    await db.commit()
