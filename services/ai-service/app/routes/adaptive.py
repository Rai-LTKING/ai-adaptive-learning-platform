"""Adaptive Learning: mức thành thạo, lộ trình gợi ý và gợi ý chủ đề cho bài học.

GET  /api/ai/mastery?course_id=...[&user_id=...]          sinh viên xem của mình; giảng viên phụ trách xem của sinh viên
GET  /api/ai/recommendations[?course_id=...&user_id=...]  lộ trình gợi ý (không có course_id: gộp mọi khóa SV đang học)
POST /api/ai/recommendations/{id}/accept                  SV bấm vào gợi ý (ACCEPTED, ghi RECOMMENDATION_CLICKED)
POST /api/ai/recommendations/{id}/skip                    SV bỏ qua (SKIPPED 3 ngày, ghi RECOMMENDATION_SKIPPED)
POST /api/ai/lessons/{lesson_id}/suggest-topics           giảng viên: chủ đề của khóa xếp theo độ gần với nội dung bài
"""

from __future__ import annotations

import asyncio
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import text

from .. import events
from ..adaptive import recommend, service
from ..adaptive.mastery import mastery_view
from ..db import connect
from ..deps.access import accessible_course_ids, is_course_staff, is_learning, require_course_access
from ..deps.auth import CurrentUser, current_user
from ..rag.embeddings import embedder
from ..rag.extract import html_to_text
from ..rag.retrieve import cosine
from ..state import ModelState

router = APIRouter(prefix="/api/ai", tags=["adaptive"])

SUGGEST_MIN_SIMILARITY = 0.78
SUGGEST_MARGIN = 0.015


@router.get("/mastery")
async def get_mastery(course_id: str = Query(...), user_id: str | None = None, user: CurrentUser = Depends(current_user)) -> dict:
    course = await require_course_access(user, course_id)
    target = user.id
    if user_id and user_id != user.id:
        if not await is_course_staff(user, course):
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Bạn chỉ xem được mức thành thạo của chính mình.")
        target = user_id
    units = await mastery_view(target, course_id)
    # `weak`: cùng quy tắc với Adaptive Engine (mastery < 0.6, đúng < 65%, ít nhất 2 câu) để giao diện không lệch gợi ý.
    return {"success": True, "data": {"units": [{**unit, "weak": recommend.is_weak(unit)} for unit in units]}}


@router.get("/recommendations")
async def get_recommendations(
    course_id: str | None = None,
    user_id: str | None = None,
    limit: int = Query(recommend.TOP_N, ge=1, le=10),
    user: CurrentUser = Depends(current_user),
) -> dict:
    now = datetime.now(timezone.utc)
    target = user.id
    if course_id:
        course = await require_course_access(user, course_id)
        if user_id and user_id != user.id:
            if not await is_course_staff(user, course):
                raise HTTPException(status.HTTP_403_FORBIDDEN, "Bạn chỉ xem được lộ trình của chính mình.")
            target = user_id
        course_ids = [course_id] if await is_learning(target, course_id) else []
    else:
        course_ids = await accessible_course_ids(user) if user.role == "STUDENT" else []
    # Làm mới song song từng khóa (mỗi khóa có thể phải tính lại mức thành thạo) thay vì lần lượt.
    await asyncio.gather(*(service.ensure_fresh(target, cid) for cid in course_ids))
    await recommend.expire_overdue(target, now)
    items = await recommend.active_recommendations(target, course_ids, limit, now)
    if target == user.id and user.role == "STUDENT":
        first_shown = {item["id"] for item in await recommend.mark_shown(items, now)}
        await asyncio.gather(*(track(user, "RECOMMENDATION_SHOWN", item, rank=rank) for rank, item in enumerate(items, start=1) if item["id"] in first_shown))
    return {"success": True, "data": {"items": items}}


async def track(user: CurrentUser, event_type: str, item: dict, **extra) -> None:
    await events.track(
        event_type,
        user_id=user.id,
        actor_role=user.role,
        course_id=item["course_id"],
        entity_id=item["id"],
        metadata={"reason_code": item["reason_code"], "item_type": item["item_type"], "item_id": item["item_id"],
                  "score": round(float(item.get("score", item.get("confidence_score", 0))), 4), **extra},
    )


async def change_status(recommendation_id: str, user: CurrentUser, action: str, event_type: str) -> dict:
    row = await recommend.set_status(recommendation_id, user.id, action)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Gợi ý không tồn tại.")
    if row["status"] in ("PENDING", "ACCEPTED") and row["status"] != action:
        await track(user, event_type, row)
        await service.push(user.id, row["course_id"])
    return {"success": True, "data": {"id": row["id"], "status": action if row["status"] in ("PENDING", "ACCEPTED") else row["status"]}}


@router.post("/recommendations/{recommendation_id}/accept")
async def accept_recommendation(recommendation_id: str, user: CurrentUser = Depends(current_user)) -> dict:
    return await change_status(recommendation_id, user, "ACCEPTED", "RECOMMENDATION_CLICKED")


@router.post("/recommendations/{recommendation_id}/skip")
async def skip_recommendation(recommendation_id: str, user: CurrentUser = Depends(current_user)) -> dict:
    return await change_status(recommendation_id, user, "SKIPPED", "RECOMMENDATION_SKIPPED")


def rank_topics(similarities: list[tuple[dict, float]]) -> list[dict]:
    """Chủ đề gần nội dung bài nhất được đánh dấu gợi ý (sát điểm cao nhất và đủ gần)."""
    ranked = sorted(similarities, key=lambda item: item[1], reverse=True)
    best = ranked[0][1] if ranked else 0.0
    return [
        {**topic, "similarity": round(score, 3), "suggested": score >= SUGGEST_MIN_SIMILARITY and score >= best - SUGGEST_MARGIN}
        for topic, score in ranked
    ]


@router.post("/lessons/{lesson_id}/suggest-topics")
async def suggest_topics(lesson_id: str, user: CurrentUser = Depends(current_user)) -> dict:
    if not ModelState.ready.is_set():
        raise HTTPException(503, "Model embedding đang khởi động, vui lòng thử lại sau ít phút.")
    async with connect() as conn:
        lesson = (await conn.execute(text("SELECT id, course_id, title, content FROM lessons WHERE id = :id"), {"id": lesson_id})).mappings().first()
        if not lesson:
            raise HTTPException(404, "Bài học không tồn tại.")
        topics = (await conn.execute(
            text("SELECT id, name, code FROM course_question_topics WHERE course_id = :c ORDER BY order_index, name"), {"c": lesson["course_id"]},
        )).mappings().all()
    course = await require_course_access(user, lesson["course_id"])
    if not await is_course_staff(user, course):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Chỉ giảng viên phụ trách được gắn chủ đề cho bài học.")
    if not topics:
        return {"success": True, "data": {"topics": []}}
    passage = f"{lesson['title']}\n{html_to_text(lesson['content'] or '')}"[:3000]
    model = embedder()
    lesson_vector, topic_vectors = await asyncio.gather(
        asyncio.to_thread(model.embed_passages, [passage]),
        asyncio.to_thread(lambda: [model.embed_query(topic["name"]) for topic in topics]),
    )
    pairs = [(dict(topic), cosine(vector, lesson_vector[0])) for topic, vector in zip(topics, topic_vectors)]
    return {"success": True, "data": {"topics": rank_topics(pairs)}}
