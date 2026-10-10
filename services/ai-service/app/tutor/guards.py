"""Điều kiện được dùng AI Tutor: khóa bật AI, không đang làm quiz, giới hạn tốc độ và hạn mức ngày."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from redis.asyncio import Redis
from sqlalchemy import text

from ..config import get_settings
from ..db import connect
from ..system_settings import ai_limits

VN_TZ = timezone(timedelta(hours=7))
_redis: Redis | None = None


def _cache() -> Redis:
    global _redis
    if _redis is None:
        _redis = Redis.from_url(get_settings().collab_sync_redis_url, socket_connect_timeout=2)
    return _redis


def utc_now_naive() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


async def active_quiz_title(user_id: str, course_id: str) -> str | None:
    """Quiz sinh viên đang làm dở trong khóa. Lượt làm bỏ dở quá thời gian làm bài (+5 phút) hoặc đã quá hạn
    quiz thì không tính, để một lượt quên nộp không khóa AI Tutor mãi mãi."""
    async with connect() as conn:
        row = (await conn.execute(
            text(
                """
                SELECT q.title
                FROM quiz_attempts a
                JOIN quizzes q ON q.id = a.quiz_id
                LEFT JOIN lessons l ON l.id = q.lesson_id
                WHERE a.user_id = :u AND a.status::text = 'IN_PROGRESS'
                  AND COALESCE(q.course_id, l.course_id) = :c
                  AND a.started_at > CAST(:now AS TIMESTAMP) - make_interval(mins => CASE WHEN q.time_limit > 0 THEN q.time_limit + 5 ELSE 180 END)
                  AND (q.due_date IS NULL OR q.due_date > CAST(:now AS TIMESTAMP) - interval '5 minutes')
                ORDER BY a.started_at DESC
                LIMIT 1
                """
            ),
            {"u": user_id, "c": course_id, "now": utc_now_naive()},
        )).first()
    return row[0] if row else None


@dataclass
class Quota:
    used_today: int
    daily_limit: int | None  # None = không giới hạn (giảng viên / admin)
    recent: int
    rate_limit: int

    @property
    def remaining_today(self) -> int | None:
        return None if self.daily_limit is None else max(0, self.daily_limit - self.used_today)


def _day_key(user_id: str) -> str:
    return f"tutor:day:{user_id}:{datetime.now(VN_TZ):%Y%m%d}"


def _rate_key(user_id: str) -> str:
    window = int(datetime.now(timezone.utc).timestamp() // 600)
    return f"tutor:rate:{user_id}:{window}"


async def read_quota(user_id: str, is_staff: bool) -> Quota:
    s = get_settings()
    daily = (await ai_limits())["tutor_daily_limit"]
    try:
        used, recent = await _cache().mget(_day_key(user_id), _rate_key(user_id))
    except Exception:  # noqa: BLE001 - Redis lỗi: không chặn người dùng
        used, recent = None, None
    return Quota(int(used or 0), None if is_staff else daily, int(recent or 0), s.tutor_rate_per_10min)


class QuotaExceeded(Exception):
    pass


async def consume_quota(user_id: str, is_staff: bool) -> Quota:
    """Tính 1 lượt hỏi. Ném QuotaExceeded (kèm thông báo) nếu vượt giới hạn (hạn mức ngày do Admin chỉnh được)."""
    s = get_settings()
    daily = (await ai_limits())["tutor_daily_limit"]
    try:
        pipe = _cache().pipeline()
        pipe.incr(_rate_key(user_id))
        pipe.expire(_rate_key(user_id), 600)
        pipe.incr(_day_key(user_id))
        pipe.expire(_day_key(user_id), 2 * 86400)
        recent, _, used, _ = await pipe.execute()
    except Exception:  # noqa: BLE001
        return Quota(0, None if is_staff else daily, 0, s.tutor_rate_per_10min)
    if recent > s.tutor_rate_per_10min:
        raise QuotaExceeded(f"Bạn hỏi hơi nhanh: tối đa {s.tutor_rate_per_10min} câu mỗi 10 phút. Vui lòng thử lại sau ít phút.")
    if not is_staff and used > daily:
        raise QuotaExceeded(f"Bạn đã dùng hết {daily} câu hỏi AI Tutor hôm nay. Hạn mức được làm mới vào 0 giờ.")
    return Quota(used, None if is_staff else daily, recent, s.tutor_rate_per_10min)


async def refund_quota(user_id: str) -> None:
    """Lượt hỏi lỗi do LLM / hệ thống thì không tính vào hạn mức ngày."""
    try:
        await _cache().decr(_day_key(user_id))
    except Exception:  # noqa: BLE001
        pass
