"""Consumer queue `ai.adaptive`: chấm điểm quiz, hoàn thành bài, nộp bài, ghi danh -> tính lại mức thành thạo
và lộ trình gợi ý của sinh viên.

Topology giống phía Node (packages/learning-events: AI_ADAPTIVE_QUEUE, AI_ADAPTIVE_ROUTING_KEYS) để sự kiện
vẫn nằm chờ trong queue bền vững khi ai-service tắt. Nhiều sự kiện của cùng sinh viên × khóa trong 30 giây
(ví dụ nộp quiz: QUIZ_GRADED + LESSON_COMPLETE) chỉ dẫn tới một lần tính.
"""

from __future__ import annotations

import asyncio
import json
import logging

import aio_pika
from aio_pika.abc import AbstractIncomingMessage

from ..adaptive import service
from ..config import get_settings

log = logging.getLogger(__name__)

EXCHANGE = "learning.events"
QUEUE = "ai.adaptive"
ROUTING_KEYS = (
    "activity.quiz.quiz_graded",
    "activity.lesson.lesson_complete",
    "activity.assignment.assignment_submit",
    "activity.course.course_enroll",
)
RETRY_DELAY_S = 5


class Debouncer:
    """Gom yêu cầu theo khóa; mỗi khóa chạy 1 lần sau `delay` giây kể từ yêu cầu ĐẦU TIÊN (không bị đẩy lùi mãi)."""

    def __init__(self, delay: float) -> None:
        self.delay = delay
        self.pending: dict[tuple[str, str], bool] = {}

    def schedule(self, user_id: str, course_id: str, recompute_mastery: bool) -> None:
        key = (user_id, course_id)
        if key in self.pending:
            self.pending[key] = self.pending[key] or recompute_mastery
            return
        self.pending[key] = recompute_mastery
        asyncio.get_running_loop().call_later(self.delay, lambda: asyncio.ensure_future(self._fire(key)))

    async def _fire(self, key: tuple[str, str]) -> None:
        recompute = self.pending.pop(key, False)
        try:
            await service.refresh(key[0], key[1], recompute_mastery=recompute)
        except Exception:  # noqa: BLE001 - một sinh viên lỗi không làm dừng consumer
            log.exception("Adaptive refresh %s failed", key)


_debouncer: Debouncer | None = None


def debouncer() -> Debouncer:
    global _debouncer
    if _debouncer is None:
        _debouncer = Debouncer(get_settings().adaptive_debounce_seconds)
    return _debouncer


def handle(event: dict) -> None:
    if event.get("actor_role") != "STUDENT" or not event.get("course_id") or not event.get("user_id"):
        return
    debouncer().schedule(event["user_id"], event["course_id"], recompute_mastery=event.get("event_type") == "QUIZ_GRADED")


async def _on_message(message: AbstractIncomingMessage) -> None:
    async with message.process(requeue=False):
        try:
            handle(json.loads(message.body))
        except json.JSONDecodeError:
            log.warning("Bỏ qua sự kiện adaptive không phải JSON")


async def run_adaptive_consumer() -> None:
    while True:
        try:
            connection = await aio_pika.connect_robust(get_settings().rabbitmq_url)
            async with connection:
                channel = await connection.channel()
                await channel.set_qos(prefetch_count=20)
                exchange = await channel.declare_exchange(EXCHANGE, aio_pika.ExchangeType.TOPIC, durable=True)
                queue = await channel.declare_queue(QUEUE, durable=True)
                for key in ROUTING_KEYS:
                    await queue.bind(exchange, routing_key=key)
                log.info("Consuming %s from RabbitMQ", QUEUE)
                await queue.consume(_on_message)
                await asyncio.Future()
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001
            log.warning("RabbitMQ unavailable for %s (%s) — retrying in %ss", QUEUE, exc, RETRY_DELAY_S)
            await asyncio.sleep(RETRY_DELAY_S)
