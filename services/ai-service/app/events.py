"""Phát sự kiện học tập (AI_SEARCH, AI_TUTOR_ASK, ...) lên exchange `learning.events` cho analytics-service.

Cùng định dạng với packages/learning-events (TypeScript). Best-effort: RabbitMQ lỗi thì bỏ qua,
không bao giờ làm hỏng request của người dùng.
"""

from __future__ import annotations

import json
import logging
import uuid
from datetime import datetime, timezone
from typing import Any

import aio_pika

from .config import get_settings

log = logging.getLogger(__name__)
EXCHANGE = "learning.events"

_connection: aio_pika.abc.AbstractRobustConnection | None = None
_exchange: aio_pika.abc.AbstractExchange | None = None


async def _get_exchange() -> aio_pika.abc.AbstractExchange | None:
    global _connection, _exchange
    if _exchange is not None and _connection is not None and not _connection.is_closed:
        return _exchange
    try:
        _connection = await aio_pika.connect_robust(get_settings().rabbitmq_url, timeout=5)
        channel = await _connection.channel()
        _exchange = await channel.declare_exchange(EXCHANGE, aio_pika.ExchangeType.TOPIC, durable=True)
        return _exchange
    except Exception as exc:  # noqa: BLE001
        log.warning("RabbitMQ unavailable, learning event skipped: %s", exc)
        _connection = _exchange = None
        return None


def build_event(event_type: str, *, user_id: str, actor_role: str, course_id: str | None, entity_type: str = "AI", entity_id: str | None = None, metadata: dict[str, Any] | None = None) -> dict[str, Any]:
    return {
        "event_id": str(uuid.uuid4()),
        "event_type": event_type,
        "user_id": user_id,
        "actor_role": actor_role,
        "course_id": course_id,
        "entity_type": entity_type,
        "entity_id": entity_id,
        "occurred_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "source": "ai-service",
        "metadata": metadata or {},
    }


async def track(event_type: str, **kwargs: Any) -> None:
    event = build_event(event_type, **kwargs)
    exchange = await _get_exchange()
    if exchange is None:
        return
    try:
        routing_key = f"activity.{event['entity_type'].lower()}.{event_type.lower()}"
        await exchange.publish(
            aio_pika.Message(json.dumps(event).encode(), content_type="application/json", delivery_mode=aio_pika.DeliveryMode.PERSISTENT),
            routing_key=routing_key,
        )
    except Exception as exc:  # noqa: BLE001
        log.warning("Publish %s failed: %s", event_type, exc)


async def close() -> None:
    global _connection, _exchange
    if _connection is not None:
        await _connection.close()
    _connection = _exchange = None
