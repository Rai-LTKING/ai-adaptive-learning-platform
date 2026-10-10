"""Điều phối Adaptive Learning cho một sinh viên trong một khóa: mức thành thạo -> lộ trình gợi ý -> realtime."""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from redis.asyncio import Redis

from .. import realtime
from ..config import get_settings
from ..deps.access import is_learning
from . import recommend
from .mastery import recompute_mastery

log = logging.getLogger(__name__)

# Gợi ý có yếu tố thời gian (hạn nộp, bài mới được giao) nên được tính lại khi đọc nếu đã cũ hơn mốc này.
FRESH_SECONDS = 30 * 60

_redis: Redis | None = None


def _client() -> Redis:
    global _redis
    if _redis is None:
        _redis = Redis.from_url(get_settings().collab_sync_redis_url, socket_connect_timeout=2)
    return _redis


def _fresh_key(user_id: str, course_id: str) -> str:
    return f"adaptive:fresh:{user_id}:{course_id}"


async def refresh(user_id: str, course_id: str, *, recompute_mastery: bool = True) -> list[dict]:
    """Tính lại mức thành thạo (nếu cần) và lộ trình, rồi đẩy `recommendations:updated` tới sinh viên."""
    if not await is_learning(user_id, course_id):
        return []
    if recompute_mastery:
        units = await recompute_mastery_for(user_id, course_id)
        log.info("Mastery %s/%s: %d đơn vị kiến thức", user_id[:8], course_id[:8], len(units))
    await recommend.refresh_recommendations(user_id, course_id)
    try:
        await _client().set(_fresh_key(user_id, course_id), "1", ex=FRESH_SECONDS)
    except Exception as exc:  # noqa: BLE001 - thiếu Redis thì chỉ tính lại nhiều hơn
        log.warning("Không ghi được mốc làm mới gợi ý: %s", exc)
    return await push(user_id, course_id)


async def push(user_id: str, course_id: str) -> list[dict]:
    items = await recommend.active_recommendations(user_id, [course_id])
    await realtime.publish(
        realtime.user_room(user_id),
        "recommendations:updated",
        {"course_id": course_id, "items": items, "updated_at": datetime.now(timezone.utc).isoformat()},
    )
    return items


async def ensure_fresh(user_id: str, course_id: str) -> None:
    """Gọi khi sinh viên mở widget: tính lại nếu lần gần nhất đã quá 30 phút (hoặc chưa từng tính)."""
    try:
        if await _client().exists(_fresh_key(user_id, course_id)):
            return
    except Exception:  # noqa: BLE001
        pass
    await refresh(user_id, course_id, recompute_mastery=True)


async def recompute_mastery_for(user_id: str, course_id: str):
    return await recompute_mastery(user_id, course_id)
