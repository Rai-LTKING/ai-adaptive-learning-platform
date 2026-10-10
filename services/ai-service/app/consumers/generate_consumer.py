"""Queue `ai.generate`: chạy các tác vụ sinh nội dung AI (tóm tắt, ghi chú, câu hỏi, flashcard, luyện tập).

API chỉ tạo dòng QUEUED rồi gửi `{job_id}` vào queue bền vững, nên tác vụ không mất khi ai-service khởi động
lại giữa chừng (tin nhắn chưa ack được giao lại). Số tác vụ chạy đồng thời = GENERATE_CONCURRENCY để không
dồn quá nhiều request lên LLM proxy. RabbitMQ lỗi thì chạy ngay trong tiến trình (vẫn giới hạn đồng thời).
"""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any

import aio_pika
from aio_pika.abc import AbstractIncomingMessage

from ..config import get_settings
from ..generation import jobs

log = logging.getLogger(__name__)

QUEUE = "ai.generate"
RETRY_DELAY_S = 5

_publisher: aio_pika.abc.AbstractRobustConnection | None = None
_channel: aio_pika.abc.AbstractChannel | None = None
_local_tasks: set[asyncio.Task[Any]] = set()


async def _publish(job_id: str) -> None:
    global _publisher, _channel
    if _publisher is None or _publisher.is_closed or _channel is None or _channel.is_closed:
        _publisher = await aio_pika.connect_robust(get_settings().rabbitmq_url, timeout=5)
        _channel = await _publisher.channel()
        await _channel.declare_queue(QUEUE, durable=True)
    await _channel.default_exchange.publish(
        aio_pika.Message(json.dumps({"job_id": job_id}).encode(), content_type="application/json", delivery_mode=aio_pika.DeliveryMode.PERSISTENT),
        routing_key=QUEUE,
    )


async def enqueue(job_id: str) -> None:
    try:
        await _publish(job_id)
    except Exception as exc:  # noqa: BLE001
        log.warning("Không gửi được tác vụ %s vào %s (%s), chạy trực tiếp", job_id, QUEUE, exc)
        task = asyncio.create_task(jobs.run_job(job_id))
        _local_tasks.add(task)
        task.add_done_callback(_local_tasks.discard)


async def _on_message(message: AbstractIncomingMessage) -> None:
    async with message.process(requeue=False):
        try:
            job_id = json.loads(message.body)["job_id"]
        except (json.JSONDecodeError, KeyError, TypeError):
            log.warning("Bỏ qua tin nhắn %s không hợp lệ", QUEUE)
            return
        await jobs.run_job(job_id, redelivered=bool(message.redelivered))


async def run_generate_consumer() -> None:
    recovered = False
    while True:
        try:
            connection = await aio_pika.connect_robust(get_settings().rabbitmq_url)
            async with connection:
                channel = await connection.channel()
                await channel.set_qos(prefetch_count=max(1, get_settings().generate_concurrency))
                queue = await channel.declare_queue(QUEUE, durable=True)
                if not recovered:
                    for job_id in await jobs.recover_stale_jobs():
                        await enqueue(job_id)
                    recovered = True
                log.info("Consuming %s from RabbitMQ", QUEUE)
                await queue.consume(_on_message)
                await asyncio.Future()
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001
            log.warning("RabbitMQ unavailable for %s (%s) — retrying in %ss", QUEUE, exc, RETRY_DELAY_S)
            await asyncio.sleep(RETRY_DELAY_S)


async def close() -> None:
    global _publisher, _channel
    if _publisher is not None:
        await _publisher.close()
    _publisher = _channel = None
