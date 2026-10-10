"""Endpoint nội bộ (X-Internal-Token): xử lý lại tài liệu, đưa lại toàn bộ khóa học vào Qdrant."""

from __future__ import annotations

import asyncio

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text

from ..db import connect
from ..deps.auth import require_internal
from ..rag import ingest
from ..state import ModelState

router = APIRouter(prefix="/internal", dependencies=[Depends(require_internal)])


def _require_model() -> None:
    if not ModelState.ready.is_set():
        raise HTTPException(503, "Model embedding chưa sẵn sàng, vui lòng thử lại sau.")


@router.post("/ingest/materials/{material_id}")
async def ingest_material(material_id: str) -> dict:
    _require_model()
    outcome = await ingest.ingest_material(material_id)
    return {"success": outcome.status != "FAILED", "data": outcome.__dict__}


@router.post("/ingest/lessons/{lesson_id}")
async def ingest_lesson(lesson_id: str) -> dict:
    _require_model()
    outcome = await ingest.ingest_lesson(lesson_id)
    return {"success": True, "data": outcome.__dict__}


class ReindexRequest(BaseModel):
    course_id: str | None = None


@router.post("/reindex")
async def reindex(body: ReindexRequest) -> dict:
    """Xử lý lại toàn bộ tài liệu + nội dung bài (dùng khi đổi model embedding hoặc lần đầu cài đặt)."""
    _require_model()
    where = "WHERE COALESCE(m.course_id, l.course_id) = :course" if body.course_id else ""
    lesson_where = "WHERE course_id = :course" if body.course_id else ""
    params = {"course": body.course_id} if body.course_id else {}
    async with connect() as conn:
        materials = (await conn.execute(text(f"SELECT m.id FROM course_materials m LEFT JOIN lessons l ON l.id = m.lesson_id {where}"), params)).scalars().all()
        lessons = (await conn.execute(text(f"SELECT id FROM lessons {lesson_where}"), params)).scalars().all()

    async def run() -> None:
        for material_id in materials:
            await ingest.ingest_material(material_id)
        for lesson_id in lessons:
            await ingest.ingest_lesson(lesson_id)

    asyncio.create_task(run())
    return {"success": True, "data": {"materials": len(materials), "lessons": len(lessons)}, "message": "Đang xử lý lại ở chế độ nền."}


@router.post("/flashcards/remind")
async def remind_flashcards() -> dict:
    """Chạy ngay lượt nhắc ôn thẻ (bình thường tự chạy lúc 19:00); vẫn chỉ 1 thông báo / sinh viên / ngày."""
    from datetime import datetime, timezone

    from ..flashcards.service import send_reminders

    return {"success": True, "data": {"sent": await send_reminders(datetime.now(timezone.utc))}}
