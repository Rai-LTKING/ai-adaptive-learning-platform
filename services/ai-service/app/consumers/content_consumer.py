"""Consumer queue `ai.ingest`: nhận sự kiện nội dung (content.#) từ lms-api và cập nhật Qdrant.

Topology (exchange learning.events, queue ai.ingest bền vững, bind content.#) giống hệt phía
Node (packages/learning-events/src/topology.ts) để sự kiện vẫn nằm chờ khi ai-service tắt.
"""

from __future__ import annotations

import asyncio
import json
import logging

import aio_pika
from aio_pika.abc import AbstractIncomingMessage

from ..config import get_settings
from ..rag import ingest
from ..state import ModelState

log = logging.getLogger(__name__)

EXCHANGE = "learning.events"
QUEUE = "ai.ingest"
RETRY_DELAY_S = 5


async def handle(routing_key: str, payload: dict) -> None:
    material_id = payload.get("material_id")
    lesson_id = payload.get("lesson_id")
    course_id = payload.get("course_id")
    if routing_key in {"content.material.created", "content.material.reindex"} and material_id:
        await ingest.ingest_material(material_id)
    elif routing_key == "content.material.deleted" and material_id:
        await ingest.remove_material(material_id)
    elif routing_key == "content.material.lesson_changed" and material_id:
        await ingest.move_material(material_id)
    elif routing_key == "content.lesson.updated" and lesson_id:
        await ingest.ingest_lesson(lesson_id)
    elif routing_key == "content.lesson.deleted" and lesson_id:
        await ingest.remove_lesson(lesson_id)
    elif routing_key == "content.course.deleted" and course_id:
        await ingest.remove_course(course_id)
    else:
        log.warning("Bỏ qua sự kiện nội dung không hợp lệ: %s %s", routing_key, payload)


async def _on_message(message: AbstractIncomingMessage) -> None:
    try:
        payload = json.loads(message.body)
    except json.JSONDecodeError:
        await message.reject(requeue=False)
        return
    try:
        await handle(message.routing_key or "", payload)
        await message.ack()
    except Exception:  # noqa: BLE001 - Qdrant/DB tạm lỗi: trả lại queue để xử lý sau
        log.exception("Xử lý %s lỗi, sẽ thử lại", message.routing_key)
        await asyncio.sleep(RETRY_DELAY_S)
        await message.nack(requeue=True)


async def run_content_consumer() -> None:
    """Chạy suốt vòng đời service; tự kết nối lại khi RabbitMQ khởi động lại."""
    await ModelState.ready.wait()  # chỉ xử lý khi model embedding đã sẵn sàng
    while True:
        try:
            connection = await aio_pika.connect_robust(get_settings().rabbitmq_url)
            async with connection:
                channel = await connection.channel()
                await channel.set_qos(prefetch_count=1)
                exchange = await channel.declare_exchange(EXCHANGE, aio_pika.ExchangeType.TOPIC, durable=True)
                queue = await channel.declare_queue(QUEUE, durable=True)
                await queue.bind(exchange, routing_key="content.#")
                log.info("Consuming %s from RabbitMQ", QUEUE)
                await queue.consume(_on_message)
                await asyncio.Future()  # chạy tới khi bị hủy
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001
            log.warning("RabbitMQ unavailable (%s) — retrying in %ss", exc, RETRY_DELAY_S)
            await asyncio.sleep(RETRY_DELAY_S)
