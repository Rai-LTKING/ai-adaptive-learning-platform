"""Flashcard ôn tập (SM-2).

GET    /api/ai/flashcards?course_id=...&due=true   thẻ của tôi (đến hạn) + thống kê
POST   /api/ai/flashcards/from-set                 {job_id, keys?} thêm thẻ từ bộ thẻ AI của bài vào bộ ôn
POST   /api/ai/flashcards                          {lesson_id, front, back} tự tạo thẻ
POST   /api/ai/flashcards/{id}/review              {grade: AGAIN|HARD|GOOD|EASY} -> SM-2 tính lần ôn sau
DELETE /api/ai/flashcards/{id}
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import text

from .. import events
from ..consumers.adaptive_consumer import debouncer
from ..db import connect
from ..deps.access import is_learning, require_course_access
from ..deps.auth import CurrentUser, current_user
from ..flashcards import service
from ..flashcards.service import FlashcardError
from ..generation import jobs

router = APIRouter(prefix="/api/ai/flashcards", tags=["flashcards"])


class FromSetBody(BaseModel):
    job_id: str
    keys: list[str] | None = Field(default=None, max_length=40)


class ManualBody(BaseModel):
    lesson_id: str
    front: str = Field(min_length=2, max_length=300)
    back: str = Field(min_length=1, max_length=700)


class ReviewBody(BaseModel):
    grade: Literal["AGAIN", "HARD", "GOOD", "EASY"]


def _http(error: FlashcardError) -> HTTPException:
    return HTTPException(error.status, error.message)


async def _refresh_path(user: CurrentUser, course_id: str | None) -> None:
    if course_id and user.role == "STUDENT" and await is_learning(user.id, course_id):
        debouncer().schedule(user.id, course_id, False)  # gợi ý "Ôn thẻ" cập nhật theo số thẻ đến hạn


@router.get("")
async def list_cards(
    course_id: str | None = None, due: bool = False, limit: int = Query(50, ge=1, le=200), user: CurrentUser = Depends(current_user),
) -> dict:
    if course_id:
        await require_course_access(user, course_id)
    now = datetime.now(timezone.utc)
    return {"success": True, "data": {
        "items": await service.list_cards(user.id, course_id, due_only=due, now=now, limit=limit),
        "stats": await service.stats(user.id, course_id, now),
    }}


@router.post("/from-set")
async def add_from_set(body: FromSetBody, user: CurrentUser = Depends(current_user)) -> dict:
    job = await jobs.load_job(body.job_id)
    if not job or job["kind"] != "FLASHCARD_SET":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy bộ thẻ.")
    await require_course_access(user, job["course_id"])
    if job["status"] == "REJECTED":
        raise HTTPException(status.HTTP_409_CONFLICT, "Giảng viên đã ẩn bộ thẻ này.")
    if job["status"] not in ("READY", "APPROVED"):
        raise HTTPException(status.HTTP_409_CONFLICT, "Bộ thẻ chưa tạo xong.")
    added = await service.add_from_set(user.id, job, body.keys, datetime.now(timezone.utc))
    await _refresh_path(user, job["course_id"])
    return {"success": True, "data": {"added": added, "stats": await service.stats(user.id, job["course_id"], datetime.now(timezone.utc))}}


@router.post("")
async def add_manual(body: ManualBody, user: CurrentUser = Depends(current_user)) -> dict:
    async with connect() as conn:
        course_id = (await conn.execute(text("SELECT course_id FROM lessons WHERE id = :id"), {"id": body.lesson_id})).scalar()
    if not course_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Bài học không tồn tại.")
    await require_course_access(user, course_id)
    card = await service.add_manual(user.id, course_id, body.lesson_id, body.front, body.back, datetime.now(timezone.utc))
    await _refresh_path(user, course_id)
    return {"success": True, "data": {"card": card}}


@router.post("/{card_id}/review")
async def review(card_id: str, body: ReviewBody, user: CurrentUser = Depends(current_user)) -> dict:
    try:
        card = await service.review_card(card_id, user.id, body.grade, datetime.now(timezone.utc))
    except FlashcardError as error:
        raise _http(error) from error
    await events.track(
        "FLASHCARD_REVIEW", user_id=user.id, actor_role=user.role, course_id=card["course_id"], entity_id=card_id,
        metadata={"grade": body.grade, "interval": card["interval"], "repetitions": card["repetitions"]},
    )
    await _refresh_path(user, card["course_id"])
    return {"success": True, "data": {"card": card}}


@router.delete("/{card_id}")
async def delete(card_id: str, user: CurrentUser = Depends(current_user)) -> dict:
    try:
        await service.delete_card(card_id, user.id)
    except FlashcardError as error:
        raise _http(error) from error
    return {"success": True, "data": {"deleted": card_id}}

