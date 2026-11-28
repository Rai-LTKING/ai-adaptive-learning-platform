"""Đưa lại tài liệu + nội dung bài vào Qdrant ở chế độ nền (một lượt chạy tại một thời điểm).

Dùng khi đổi model embedding, lần đầu cài đặt, hoặc khi dữ liệu được nạp thẳng vào DB (seed) nên chưa từng qua bước ingest.
"""

from __future__ import annotations

import asyncio
import logging
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone

from sqlalchemy import text

from ..db import connect
from . import ingest

log = logging.getLogger("ai-service.reindex")


@dataclass
class ReindexProgress:
    running: bool = False
    course_id: str | None = None
    total: int = 0
    done: int = 0
    processed: int = 0
    skipped: int = 0
    failed: int = 0
    chunks: int = 0
    started_at: str | None = None
    finished_at: str | None = None
    errors: list[str] = field(default_factory=list)


progress = ReindexProgress()
_task: asyncio.Task | None = None


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


async def _targets(course_id: str | None) -> tuple[list[str], list[str]]:
    """Tài liệu và bài học của các khóa chưa bị xóa (hoặc của một khóa)."""
    params = {"course": course_id} if course_id else {}
    course_cond = "AND c.id = :course" if course_id else ""
    async with connect() as conn:
        materials = (await conn.execute(text(
            f"""
            SELECT m.id FROM course_materials m
            LEFT JOIN lessons l ON l.id = m.lesson_id
            JOIN courses c ON c.id = COALESCE(m.course_id, l.course_id)
            WHERE c.deleted_at IS NULL {course_cond}
            """
        ), params)).scalars().all()
        lessons = (await conn.execute(text(
            f"SELECT l.id FROM lessons l JOIN courses c ON c.id = l.course_id WHERE c.deleted_at IS NULL {course_cond}"
        ), params)).scalars().all()
    return list(materials), list(lessons)


def _record(outcome: ingest.IngestOutcome, label: str) -> None:
    progress.done += 1
    progress.chunks += outcome.chunks
    if outcome.status == "PROCESSED":
        progress.processed += 1
    elif outcome.status == "SKIPPED":
        progress.skipped += 1
    else:
        progress.failed += 1
        if len(progress.errors) < 10:
            progress.errors.append(f"{label}: {outcome.error or 'lỗi không rõ'}")


async def _run(materials: list[str], lessons: list[str]) -> None:
    jobs = [("material", m, ingest.ingest_material) for m in materials] + [("lesson", l, ingest.ingest_lesson) for l in lessons]
    for kind, item_id, fn in jobs:
        try:
            _record(await fn(item_id), f"{kind} {item_id}")
        except Exception as exc:  # noqa: BLE001 - một mục lỗi không dừng cả lượt
            log.exception("Reindex %s %s failed", kind, item_id)
            _record(ingest.IngestOutcome(status="FAILED", error=str(exc)[:200]), f"{kind} {item_id}")
    progress.running = False
    progress.finished_at = _now()
    log.info("Reindex done: %s", asdict(progress))


async def start(course_id: str | None = None) -> dict | None:
    """Bắt đầu một lượt; trả None nếu đang có lượt khác chạy."""
    global progress, _task
    if progress.running:
        return None
    materials, lessons = await _targets(course_id)
    progress = ReindexProgress(running=True, course_id=course_id, total=len(materials) + len(lessons), started_at=_now())
    _task = asyncio.create_task(_run(materials, lessons))
    return {"materials": len(materials), "lessons": len(lessons)}


def status() -> dict:
    return asdict(progress)
