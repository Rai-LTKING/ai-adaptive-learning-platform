"""Bộ thẻ ôn tập của sinh viên: thêm từ bộ thẻ AI / tự tạo, ôn theo SM-2, nhắc ôn lúc 19:00 mỗi ngày."""

from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from redis.asyncio import Redis
from sqlalchemy import text

from .. import realtime
from ..config import get_settings
from ..db import connect, transaction
from . import sm2

log = logging.getLogger(__name__)
VN_TZ = timezone(timedelta(hours=7))

_redis: Redis | None = None


def _cache() -> Redis:
    global _redis
    if _redis is None:
        _redis = Redis.from_url(get_settings().collab_sync_redis_url, socket_connect_timeout=2)
    return _redis


def utc_naive(value: datetime) -> datetime:
    return value.astimezone(timezone.utc).replace(tzinfo=None)


def vn_day_bounds(now: datetime) -> tuple[datetime, datetime]:
    """Đầu và cuối ngày (giờ Việt Nam) của `now`, đổi về UTC naive để so với cột timestamp."""
    local = now.astimezone(VN_TZ)
    start = local.replace(hour=0, minute=0, second=0, microsecond=0)
    return utc_naive(start), utc_naive(start + timedelta(days=1))


class FlashcardError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


def card_view(row: dict[str, Any]) -> dict[str, Any]:
    state = sm2.CardState(row["repetitions"], row["repetition_interval"], row["ease_factor"], row["lapses"])
    return {
        "id": row["id"], "course_id": row["course_id"], "lesson_id": row["lesson_id"], "lesson_title": row.get("lesson_title"),
        "front": row["front_side"], "back": row["back_side"], "is_ai_generated": row["is_ai_generated"],
        "repetitions": row["repetitions"], "interval": row["repetition_interval"], "ease": row["ease_factor"], "lapses": row["lapses"],
        "next_review_at": row["next_review_at"], "last_reviewed_at": row["last_reviewed_at"], "preview": sm2.preview(state),
    }


async def add_from_set(user_id: str, job: dict[str, Any], keys: list[str] | None, now: datetime) -> int:
    cards = [card for card in (job.get("content") or {}).get("cards") or [] if keys is None or card["key"] in keys]
    if not cards:
        return 0
    added = 0
    async with transaction() as conn:
        for card in cards:
            result = await conn.execute(
                text(
                    """
                    INSERT INTO flashcards (id, user_id, lesson_id, course_id, front_side, back_side, repetition_interval, ease_factor,
                        repetitions, lapses, next_review_at, is_ai_generated, source_content_id, source_card_key, created_at)
                    VALUES (:id, :u, :lesson, :course, :front, :back, 1, :ease, 0, 0, :now, true, :job, :key, :now)
                    ON CONFLICT (user_id, source_content_id, source_card_key) DO NOTHING
                    """
                ),
                {"id": str(uuid.uuid4()), "u": user_id, "lesson": job["lesson_id"], "course": job["course_id"], "front": card["front"],
                 "back": card["back"], "ease": sm2.DEFAULT_EASE, "now": utc_naive(now), "job": job["id"], "key": card["key"]},
            )
            added += result.rowcount or 0
    return added


async def add_manual(user_id: str, course_id: str, lesson_id: str, front: str, back: str, now: datetime) -> dict[str, Any]:
    card_id = str(uuid.uuid4())
    async with transaction() as conn:
        await conn.execute(
            text(
                """
                INSERT INTO flashcards (id, user_id, lesson_id, course_id, front_side, back_side, repetition_interval, ease_factor,
                    repetitions, lapses, next_review_at, is_ai_generated, created_at)
                VALUES (:id, :u, :lesson, :course, :front, :back, 1, :ease, 0, 0, :now, false, :now)
                """
            ),
            {"id": card_id, "u": user_id, "lesson": lesson_id, "course": course_id, "front": front.strip(), "back": back.strip(),
             "ease": sm2.DEFAULT_EASE, "now": utc_naive(now)},
        )
    return await load_card(card_id, user_id)


async def load_card(card_id: str, user_id: str) -> dict[str, Any]:
    async with connect() as conn:
        row = (await conn.execute(
            text("SELECT f.*, l.title AS lesson_title FROM flashcards f JOIN lessons l ON l.id = f.lesson_id WHERE f.id = :id AND f.user_id = :u"),
            {"id": card_id, "u": user_id},
        )).mappings().first()
    if not row:
        raise FlashcardError(404, "Không tìm thấy thẻ.")
    return card_view(dict(row))


async def list_cards(user_id: str, course_id: str | None, *, due_only: bool, now: datetime, limit: int = 50) -> list[dict[str, Any]]:
    clauses = ["f.user_id = :u"]
    params: dict[str, Any] = {"u": user_id, "now": utc_naive(now), "n": limit}
    if course_id:
        clauses.append("COALESCE(f.course_id, l.course_id) = :c")
        params["c"] = course_id
    if due_only:
        clauses.append("(f.next_review_at IS NULL OR f.next_review_at <= :now)")
    async with connect() as conn:
        rows = (await conn.execute(
            text(
                f"""
                SELECT f.*, l.title AS lesson_title FROM flashcards f JOIN lessons l ON l.id = f.lesson_id
                WHERE {' AND '.join(clauses)}
                ORDER BY f.next_review_at NULLS FIRST, f.created_at LIMIT :n
                """
            ),
            params,
        )).mappings().all()
    return [card_view(dict(row)) for row in rows]


async def stats(user_id: str, course_id: str | None, now: datetime) -> dict[str, int]:
    start, end = vn_day_bounds(now)
    course_clause = "AND COALESCE(f.course_id, l.course_id) = :c" if course_id else ""
    async with connect() as conn:
        row = (await conn.execute(
            text(
                f"""
                SELECT COUNT(*) AS total,
                       COUNT(*) FILTER (WHERE f.next_review_at IS NULL OR f.next_review_at <= :now) AS due,
                       COUNT(*) FILTER (WHERE f.next_review_at <= :end_of_day) AS due_today,
                       COUNT(*) FILTER (WHERE f.last_reviewed_at IS NULL) AS new,
                       COUNT(*) FILTER (WHERE f.last_reviewed_at >= :start_of_day) AS reviewed_today
                FROM flashcards f JOIN lessons l ON l.id = f.lesson_id
                WHERE f.user_id = :u {course_clause}
                """
            ),
            {"u": user_id, "c": course_id, "now": utc_naive(now), "start_of_day": start, "end_of_day": end},
        )).mappings().first()
    return {key: int(row[key] or 0) for key in ("total", "due", "due_today", "new", "reviewed_today")}


async def review_card(card_id: str, user_id: str, grade: str, now: datetime) -> dict[str, Any]:
    q = sm2.GRADES[grade]
    async with transaction() as conn:
        row = (await conn.execute(
            text("SELECT * FROM flashcards WHERE id = :id AND user_id = :u FOR UPDATE"), {"id": card_id, "u": user_id},
        )).mappings().first()
        if not row:
            raise FlashcardError(404, "Không tìm thấy thẻ.")
        state = sm2.review(sm2.CardState(row["repetitions"], row["repetition_interval"], row["ease_factor"], row["lapses"]), q)
        await conn.execute(
            text(
                """
                UPDATE flashcards SET repetitions = :rep, repetition_interval = :interval, ease_factor = :ease, lapses = :lapses,
                    next_review_at = :next, last_reviewed_at = :now WHERE id = :id
                """
            ),
            {"rep": state.repetitions, "interval": state.interval, "ease": state.ease, "lapses": state.lapses,
             "next": utc_naive(sm2.next_review_at(now, state.interval)), "now": utc_naive(now), "id": card_id},
        )
    return await load_card(card_id, user_id)


async def delete_card(card_id: str, user_id: str) -> None:
    async with transaction() as conn:
        result = await conn.execute(text("DELETE FROM flashcards WHERE id = :id AND user_id = :u"), {"id": card_id, "u": user_id})
    if not result.rowcount:
        raise FlashcardError(404, "Không tìm thấy thẻ.")


# ---------------------------------------------------------------- nhắc ôn 19:00


def seconds_until(hour: int, now: datetime) -> float:
    local = now.astimezone(VN_TZ)
    target = local.replace(hour=hour, minute=0, second=0, microsecond=0)
    if target <= local:
        target += timedelta(days=1)
    return (target - local).total_seconds()


async def send_reminders(now: datetime) -> int:
    """Mỗi sinh viên có thẻ đến hạn hôm nay mà chưa ôn trong ngày: đúng 1 thông báo realtime / ngày."""
    start, end = vn_day_bounds(now)
    day = now.astimezone(VN_TZ).strftime("%Y%m%d")
    async with connect() as conn:
        rows = (await conn.execute(
            text(
                """
                SELECT f.user_id, COUNT(*) AS due,
                       (ARRAY_AGG(COALESCE(f.course_id, l.course_id) ORDER BY f.next_review_at))[1] AS course_id
                FROM flashcards f JOIN lessons l ON l.id = f.lesson_id JOIN users u ON u.id = f.user_id
                WHERE f.next_review_at <= :end_of_day AND u.role::text = 'STUDENT'
                  AND NOT EXISTS (SELECT 1 FROM flashcards r WHERE r.user_id = f.user_id AND r.last_reviewed_at >= :start_of_day)
                GROUP BY f.user_id
                """
            ),
            {"start_of_day": start, "end_of_day": end},
        )).mappings().all()
    sent = 0
    for row in rows:
        try:
            first = await _cache().set(f"flashcards:reminded:{row['user_id']}:{day}", "1", nx=True, ex=36 * 3600)
        except Exception:  # noqa: BLE001 - không có Redis thì bỏ qua lượt nhắc, tránh gửi trùng
            return sent
        if not first:
            continue
        notification = {
            "id": str(uuid.uuid4()), "user_id": row["user_id"], "title": "Ôn thẻ ghi nhớ hôm nay",
            "message": f"Bạn có {row['due']} thẻ ghi nhớ đến hạn ôn. Chỉ mất vài phút để giữ kiến thức không bị quên.",
            "type": "REMINDER", "link_url": f"/courses/{row['course_id']}/learn?reviewCards=1", "is_read": False, "created_at": utc_naive(now),
        }
        async with transaction() as conn:
            await conn.execute(
                text(
                    """
                    INSERT INTO notifications (id, user_id, title, message, type, link_url, is_read, created_at)
                    VALUES (:id, :user_id, :title, :message, CAST(:type AS "NotificationType"), :link_url, :is_read, :created_at)
                    """
                ),
                notification,
            )
        await realtime.publish(realtime.user_room(row["user_id"]), "notification:new", {**notification, "created_at": notification["created_at"].isoformat() + "Z"})
        sent += 1
    return sent


async def run_reminder_loop() -> None:
    hour = get_settings().flashcard_reminder_hour
    while True:
        await asyncio.sleep(seconds_until(hour, datetime.now(timezone.utc)))
        try:
            sent = await send_reminders(datetime.now(timezone.utc))
            log.info("Đã gửi %d nhắc ôn thẻ ghi nhớ", sent)
        except Exception:  # noqa: BLE001
            log.exception("Gửi nhắc ôn thẻ thất bại")
        await asyncio.sleep(60)
