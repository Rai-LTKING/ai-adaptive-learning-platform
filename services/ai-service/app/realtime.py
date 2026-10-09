"""Đẩy sự kiện realtime qua kênh Redis `collab:sync`; collab-service phát lại vào room Socket.IO."""

from __future__ import annotations

import json
import logging
from typing import Any

from redis.asyncio import Redis

from .config import get_settings

log = logging.getLogger(__name__)
_client: Redis | None = None


def _redis() -> Redis:
    global _client
    if _client is None:
        _client = Redis.from_url(get_settings().collab_sync_redis_url, socket_connect_timeout=3)
    return _client


async def publish(room: str, event: str, data: Any) -> None:
    try:
        await _redis().publish("collab:sync", json.dumps({"room": room, "event": event, "data": data}, default=str))
    except Exception as exc:  # realtime là best-effort
        log.warning("Realtime publish %s failed: %s", event, exc)


def staff_room(course_id: str) -> str:
    return f"course:{course_id}:staff"


def user_room(user_id: str) -> str:
    return f"user:{user_id}"


async def close() -> None:
    global _client
    if _client is not None:
        await _client.aclose()
        _client = None
