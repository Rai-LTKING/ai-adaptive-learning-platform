"""Khung tác vụ sinh nội dung AI (tuần 12, dùng chung cho tóm tắt, ghi chú, câu hỏi, flashcard, luyện tập).

Vòng đời một dòng AI_Generated_Contents:
    QUEUED -> RUNNING -> READY -> APPROVED | REJECTED      (giảng viên duyệt / ẩn)
                      -> FAILED                            (lỗi LLM, sai định dạng sau 1 lần sửa)

- Tác vụ chạy bất đồng bộ qua queue RabbitMQ `ai.generate` (consumers/generate_consumer.py); tiến độ đẩy
  realtime `ai:job_updated` tới room `user:<id>` của những người đang chờ tác vụ đó.
- Cache theo `source_hash` = hash(loại, phiên bản prompt, nội dung nguồn, tham số): nội dung bài không đổi thì
  dùng lại kết quả cũ, không gọi LLM lại. Giảng viên có thể bấm "Tạo lại" (force) để lấy bản mới.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

from redis.asyncio import Redis
from sqlalchemy import text

from .. import realtime
from ..config import get_settings
from ..db import connect, transaction
from ..json_time import utc_fields
from ..llm.client import LLMUnavailableError
from ..system_settings import ai_limits
from .registry import GeneratorSpec, get_spec
from .structured import CallStats, GenerationError

log = logging.getLogger(__name__)

VN_TZ = timezone(timedelta(hours=7))
ACTIVE = ("QUEUED", "RUNNING")
REUSABLE = ("QUEUED", "RUNNING", "READY", "APPROVED")
WATCH_TTL = 2 * 3600
STALE_RUNNING = timedelta(minutes=15)

_redis: Redis | None = None
_slots: asyncio.Semaphore | None = None


def _cache() -> Redis:
    global _redis
    if _redis is None:
        _redis = Redis.from_url(get_settings().collab_sync_redis_url, socket_connect_timeout=2)
    return _redis


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class QuotaExceededError(GenerationError):
    pass


@dataclass
class GenerationRequest:
    kind: str
    course_id: str
    lesson_id: str | None
    quiz_id: str | None
    params: dict[str, Any]
    user_id: str


@dataclass
class JobContext:
    job: dict[str, Any]
    spec: GeneratorSpec
    stats: CallStats = field(default_factory=CallStats)
    progress: Callable[[int], Awaitable[None]] = field(default=lambda pct: asyncio.sleep(0))

    @property
    def params(self) -> dict[str, Any]:
        return self.job.get("params") or {}


def source_hash(kind: str, version: str, source: str, params: dict[str, Any]) -> str:
    payload = json.dumps({"kind": kind, "version": version, "params": params}, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(f"{payload}\x1d{source}".encode()).hexdigest()


def serialize(row: dict[str, Any], *, with_content: bool = True) -> dict[str, Any]:
    data = {
        key: row.get(key)
        for key in ("id", "course_id", "lesson_id", "quiz_id", "kind", "status", "progress", "params", "model", "error",
                    "requested_by", "approved_by", "approved_at", "created_at", "updated_at")
    }
    if with_content:
        data["content"] = row.get("content")
    return utc_fields(data, "created_at", "updated_at", "approved_at")


async def load_job(job_id: str) -> dict[str, Any] | None:
    async with connect() as conn:
        row = (await conn.execute(text("SELECT * FROM ai_generated_contents WHERE id = :id"), {"id": job_id})).mappings().first()
    return dict(row) if row else None


# ---------------------------------------------------------------- người chờ + realtime


def _watch_key(job_id: str) -> str:
    return f"ai:job:watchers:{job_id}"


async def watch(job_id: str, user_id: str) -> None:
    try:
        pipe = _cache().pipeline()
        pipe.sadd(_watch_key(job_id), user_id)
        pipe.expire(_watch_key(job_id), WATCH_TTL)
        await pipe.execute()
    except Exception:  # noqa: BLE001 - realtime là phụ, giao diện vẫn có thể hỏi lại qua REST
        pass


async def notify(row: dict[str, Any]) -> None:
    try:
        watchers = {member.decode() if isinstance(member, bytes) else member for member in await _cache().smembers(_watch_key(row["id"]))}
    except Exception:  # noqa: BLE001
        watchers = set()
    watchers.add(row["requested_by"])
    event = {**serialize(row, with_content=False), "updated_at": datetime.now(timezone.utc).isoformat()}
    for user_id in watchers:
        await realtime.publish(realtime.user_room(user_id), "ai:job_updated", event)


# ---------------------------------------------------------------- hạn mức sinh nội dung của sinh viên


def _quota_key(user_id: str) -> str:
    return f"gen:day:{user_id}:{datetime.now(VN_TZ):%Y%m%d}"


def _charged_key(job_id: str) -> str:
    return f"gen:charged:{job_id}"


async def consume_quota(user_id: str, limit: int) -> None:
    try:
        used = await _cache().incr(_quota_key(user_id))
        await _cache().expire(_quota_key(user_id), 2 * 86400)
    except Exception:  # noqa: BLE001 - Redis lỗi: không chặn
        return
    if used > limit:
        await refund_quota(user_id)
        raise QuotaExceededError(f"Bạn đã dùng hết {limit} lượt tạo nội dung AI hôm nay. Nội dung đã có sẵn vẫn xem được bình thường.")


async def refund_quota(user_id: str) -> None:
    try:
        await _cache().decr(_quota_key(user_id))
    except Exception:  # noqa: BLE001
        pass


# ---------------------------------------------------------------- tạo / chạy tác vụ


async def find_reusable(request: GenerationRequest, spec: GeneratorSpec, digest: str, *, include_rejected: bool) -> dict[str, Any] | None:
    statuses = list(REUSABLE) + (["REJECTED"] if include_rejected else [])
    clauses = [
        "kind = :kind", "course_id = :course", "lesson_id IS NOT DISTINCT FROM :lesson", "quiz_id IS NOT DISTINCT FROM :quiz",
        "source_hash = :hash", "status = ANY(:statuses)",
    ]
    params: dict[str, Any] = {"kind": request.kind, "course": request.course_id, "lesson": request.lesson_id, "quiz": request.quiz_id,
                              "hash": digest, "statuses": statuses}
    if spec.audience == "self":
        clauses.append("requested_by = :user")
        params["user"] = request.user_id
    async with connect() as conn:
        row = (await conn.execute(
            text(f"SELECT * FROM ai_generated_contents WHERE {' AND '.join(clauses)} ORDER BY created_at DESC LIMIT 1"), params,
        )).mappings().first()
    return dict(row) if row else None


async def create_job(request: GenerationRequest, *, force: bool, is_staff: bool) -> tuple[dict[str, Any], bool]:
    """Trả về (tác vụ, có_tạo_mới). Trùng nguồn + tham số thì dùng lại kết quả cũ (trừ khi giảng viên chọn tạo lại)."""
    spec = get_spec(request.kind)
    assert spec is not None
    digest = source_hash(spec.kind, spec.version, await spec.source_text(request), request.params)
    if not force:
        existing = await find_reusable(request, spec, digest, include_rejected=spec.audience == "course" and not is_staff)
        if existing:
            await watch(existing["id"], request.user_id)
            return existing, False
    if not is_staff:
        await consume_quota(request.user_id, (await ai_limits())["generate_daily_limit"])
    now = _now()
    job_id = str(uuid.uuid4())
    if not is_staff:
        try:
            await _cache().set(_charged_key(job_id), request.user_id, ex=86400)
        except Exception:  # noqa: BLE001
            pass
    async with transaction() as conn:
        await conn.execute(
            text(
                """
                INSERT INTO ai_generated_contents (id, course_id, lesson_id, quiz_id, kind, status, source_hash, params, progress, requested_by, created_at, updated_at)
                VALUES (:id, :course, :lesson, :quiz, :kind, 'QUEUED', :hash, CAST(:params AS jsonb), 0, :user, :now, :now)
                """
            ),
            {"id": job_id, "course": request.course_id, "lesson": request.lesson_id, "quiz": request.quiz_id, "kind": request.kind,
             "hash": digest, "params": json.dumps(request.params, ensure_ascii=False), "user": request.user_id, "now": now},
        )
    await watch(job_id, request.user_id)
    row = await load_job(job_id)
    assert row is not None
    return row, True


async def claim(job_id: str, *, redelivered: bool) -> dict[str, Any] | None:
    """Chuyển QUEUED -> RUNNING (nguyên tử). Tin nhắn giao lại sau khi service chết thì nhận cả tác vụ đang RUNNING."""
    allowed = ["QUEUED", "RUNNING"] if redelivered else ["QUEUED"]
    now = _now()
    async with transaction() as conn:
        row = (await conn.execute(
            text(
                """
                UPDATE ai_generated_contents SET status = 'RUNNING', progress = 5, error = NULL, updated_at = :now
                WHERE id = :id AND (status = ANY(:allowed) OR (status = 'RUNNING' AND updated_at < :stale))
                RETURNING *
                """
            ),
            {"id": job_id, "allowed": allowed, "now": now, "stale": now - STALE_RUNNING},
        )).mappings().first()
    return dict(row) if row else None


async def update_job(job_id: str, **values: Any) -> dict[str, Any] | None:
    sets = ", ".join(f"{key} = CAST(:{key} AS jsonb)" if key == "content" else f"{key} = :{key}" for key in values)
    if "content" in values:
        values["content"] = json.dumps(values["content"], ensure_ascii=False, default=str)
    async with transaction() as conn:
        row = (await conn.execute(
            text(f"UPDATE ai_generated_contents SET {sets}, updated_at = :updated WHERE id = :id RETURNING *"),
            {**values, "id": job_id, "updated": _now()},
        )).mappings().first()
    return dict(row) if row else None


def _slots_semaphore() -> asyncio.Semaphore:
    global _slots
    if _slots is None:
        _slots = asyncio.Semaphore(max(1, get_settings().generate_concurrency))
    return _slots


async def run_job(job_id: str, *, redelivered: bool = False) -> None:
    async with _slots_semaphore():
        row = await claim(job_id, redelivered=redelivered)
        if row is None:
            return  # đã chạy xong / đang chạy ở nơi khác
        spec = get_spec(row["kind"])
        await notify(row)
        last_pct = 5

        async def progress(pct: int) -> None:
            nonlocal last_pct
            pct = max(last_pct, min(95, int(pct)))
            if pct - last_pct < 5:
                return
            last_pct = pct
            updated = await update_job(job_id, progress=pct)
            if updated:
                await notify(updated)

        ctx = JobContext(row, spec, progress=progress) if spec else None
        try:
            if ctx is None:
                raise GenerationError(f"Loại nội dung {row['kind']} không còn được hỗ trợ.")
            content = await ctx.spec.run(ctx)
            final = await update_job(job_id, status="READY", progress=100, content=content, model=", ".join(ctx.stats.models)[:80] or None)
        except GenerationError as exc:
            final = await fail(row, str(exc))
        except LLMUnavailableError:
            final = await fail(row, "Dịch vụ AI tạm thời không phản hồi, vui lòng thử lại sau ít phút.")
        except Exception:  # noqa: BLE001 - lỗi lập trình / dữ liệu: ghi log, báo lỗi chung
            log.exception("Generation job %s failed", job_id)
            final = await fail(row, "Lỗi hệ thống khi tạo nội dung. Vui lòng thử lại.")
        if final:
            await notify(final)


async def fail(row: dict[str, Any], message: str) -> dict[str, Any] | None:
    """Tác vụ lỗi: hoàn lại lượt tạo cho sinh viên đã bị tính lượt (giảng viên không bị tính)."""
    try:
        charged = await _cache().getdel(_charged_key(row["id"]))
    except Exception:  # noqa: BLE001
        charged = None
    if charged:
        await refund_quota(row["requested_by"])
    return await update_job(row["id"], status="FAILED", error=message[:2000])


async def recover_stale_jobs() -> list[str]:
    """Khi khởi động: tác vụ RUNNING quá lâu là bị gián đoạn -> FAILED; trả về các tác vụ QUEUED cần đưa lại vào queue."""
    now = _now()
    async with transaction() as conn:
        await conn.execute(
            text("UPDATE ai_generated_contents SET status = 'FAILED', error = :msg, updated_at = :now WHERE status = 'RUNNING' AND updated_at < :stale"),
            {"msg": "Tác vụ bị gián đoạn do dịch vụ AI khởi động lại. Vui lòng tạo lại.", "now": now, "stale": now - STALE_RUNNING},
        )
        queued = (await conn.execute(
            text("SELECT id FROM ai_generated_contents WHERE status = 'QUEUED' AND created_at < :since ORDER BY created_at"),
            {"since": now - timedelta(minutes=1)},
        )).scalars().all()
    return list(queued)
