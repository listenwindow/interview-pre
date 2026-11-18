from fastapi import APIRouter

from app.models.import_job import ImportChunk, ImportJob

router = APIRouter(prefix="/api/admin/imports", tags=["admin-imports"])


def serialize_progress(job: ImportJob, chunks: list[ImportChunk]) -> dict[str, int | str | None]:
    """把任务实体转换成前端进度条使用的 JSON 字段。"""
    return {
        "id": job.id,
        "filename": job.filename,
        "status": job.status,
        "total_chunks": job.total_chunks,
        "done_chunks": job.done_chunks,
        "failed_chunks": sum(chunk.status == "failed" for chunk in chunks),
    }
