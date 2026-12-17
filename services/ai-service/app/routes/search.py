"""Semantic Search trên tài liệu và nội dung bài học (không dùng LLM: nhanh, không tốn lượt).

GET /api/ai/search?q=...&course_id=...&lesson_id=...&limit=10
- Có course_id: tìm trong khóa đó (sinh viên phải đang học; giảng viên phụ trách / admin được xem).
- Không có course_id: tìm trong mọi khóa sinh viên đang học (giảng viên: các khóa mình dạy).
"""

from __future__ import annotations

import hashlib
import json
import time

from fastapi import APIRouter, Depends, HTTPException, Query
from redis.asyncio import Redis
from sqlalchemy import text

from .. import events
from ..config import get_settings
from ..db import connect
from ..deps.access import accessible_course_ids, course_titles, is_course_staff, require_course_access
from ..deps.auth import CurrentUser, current_user
from ..rag.retrieve import Hit, relevant_hits, retrieve
from ..rag.snippets import contains_all, highlight_terms, make_snippet, query_terms
from ..state import ModelState
from ..usage import log_usage

router = APIRouter(prefix="/api/ai", tags=["search"])

CACHE_TTL_S = 300

_redis: Redis | None = None


def _cache() -> Redis:
    global _redis
    if _redis is None:
        _redis = Redis.from_url(get_settings().collab_sync_redis_url, socket_connect_timeout=2)
    return _redis


def search_hits(hits: list[Hit], query: str | None) -> list[Hit]:
    """Nguồn hiển thị cho ô tìm kiếm.

    Cổng liên quan của AI Tutor (`relevant_hits`) chặt để AI không trả lời bừa, nhưng ô tìm kiếm là tìm đúng chữ: truy
    vấn ngắn như "RAG", "biến trong", "gateway" có cosine thấp nên bị loại hết dù tài liệu có đúng các từ đó. Khi cổng
    không cho qua, vẫn trả các đoạn chứa đủ mọi từ khóa (không phân biệt dấu), xếp theo hạng BM25.
    """
    relevant = relevant_hits(hits, query)
    if relevant or not query:
        return relevant
    terms = query_terms(query)
    if not terms:
        return []
    keyword = [h for h in hits if h.sparse_rank is not None and contains_all(h.text, terms)]
    return sorted(keyword, key=lambda h: h.sparse_rank or 0)


def group_results(hits: list[Hit], terms: list[str], titles: dict[str, str], limit: int, query: str | None = None) -> list[dict]:
    """Mỗi tài liệu / bài học một kết quả (đoạn khớp nhất), kèm số đoạn khớp khác trong cùng nguồn."""
    groups: dict[str, dict] = {}
    for hit in search_hits(hits, query):
        group = groups.get(hit.source_key)
        if group:
            group["matches"] += 1
            continue
        snippet, highlights = make_snippet(hit.text, terms)
        groups[hit.source_key] = {
            "source_type": hit.source_type,
            "course_id": hit.course_id,
            "course_title": titles.get(hit.course_id),
            "lesson_id": hit.lesson_id,
            "lesson_title": hit.lesson_title,
            "material_id": hit.material_id,
            "title": hit.source_title,
            "file_url": hit.file_url,
            "page": hit.page,
            "snippet": snippet,
            "highlights": highlights,
            "score": round(hit.score, 4),
            "similarity": round(hit.dense_score, 3) if hit.dense_score is not None else None,
            "matches": 1,
        }
        if len(groups) >= limit:
            break
    return list(groups.values())


@router.get("/search")
async def search(
    q: str = Query(..., min_length=2, max_length=300),
    course_id: str | None = None,
    lesson_id: str | None = None,
    limit: int = Query(10, ge=1, le=20),
    user: CurrentUser = Depends(current_user),
) -> dict:
    if not ModelState.ready.is_set():
        raise HTTPException(503, "Chức năng tìm kiếm đang khởi động, vui lòng thử lại sau ít phút.")
    if course_id:
        course = await require_course_access(user, course_id)
        # Giảng viên tắt AI cho khóa thì sinh viên cũng không dùng tìm kiếm AI (giống AI Tutor).
        if not course.ai_enabled and not await is_course_staff(user, course):
            raise HTTPException(403, "Khóa học này đang tắt các chức năng AI.")
        course_ids = [course_id]
    else:
        course_ids = await accessible_course_ids(user)
        if course_ids and user.role == "STUDENT":
            async with connect() as conn:
                enabled = await conn.execute(text("SELECT id FROM courses WHERE id = ANY(:ids) AND ai_enabled"), {"ids": course_ids})
                course_ids = [row[0] for row in enabled.all()]
        if not course_ids:
            return {"success": True, "data": {"query": q, "terms": query_terms(q), "results": []}}

    query = " ".join(q.split())
    started = time.perf_counter()
    cache_key = "ai:search:" + hashlib.sha1(json.dumps([query.lower(), sorted(course_ids), lesson_id, limit]).encode()).hexdigest()
    try:
        cached = await _cache().get(cache_key)
    except Exception:  # noqa: BLE001
        cached = None
    if cached:
        results = json.loads(cached)
    else:
        hits = await retrieve(query, course_ids, lesson_id=lesson_id, limit=limit * 4, candidates=40)
        results = group_results(hits, highlight_terms(query), await course_titles(course_ids), limit, query)
        try:
            await _cache().set(cache_key, json.dumps(results), ex=CACHE_TTL_S)
        except Exception:  # noqa: BLE001
            pass

    latency = int((time.perf_counter() - started) * 1000)
    await log_usage("SEARCH", "OK", user_id=user.id, course_id=course_id, latency_ms=latency)
    await events.track(
        "AI_SEARCH",
        user_id=user.id,
        actor_role=user.role,
        course_id=course_id,
        metadata={"query": query[:100], "results": len(results), "scope": "course" if course_id else "all"},
    )
    return {"success": True, "data": {"query": query, "terms": query_terms(query), "results": results, "latency_ms": latency}}
