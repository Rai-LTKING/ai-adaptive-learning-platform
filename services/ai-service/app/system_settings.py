"""Hạn mức AI do Admin chỉnh trong /admin (bảng System_Settings, khóa `ai.limits`), mặc định lấy từ .env.

Đọc qua bộ đệm 60 giây để không truy vấn DB ở mỗi câu hỏi; Admin lưu thì xóa bộ đệm ngay.
"""

from __future__ import annotations

import json
import time
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import text

from .config import get_settings
from .db import connect, transaction

LIMITS_KEY = "ai.limits"
CACHE_SECONDS = 60
_cache: tuple[float, dict[str, int]] | None = None


def defaults() -> dict[str, int]:
    s = get_settings()
    return {"tutor_daily_limit": s.tutor_daily_limit, "generate_daily_limit": s.generate_daily_limit}


def merge(stored: Any) -> dict[str, int]:
    values = defaults()
    if isinstance(stored, str):
        stored = json.loads(stored)
    if isinstance(stored, dict):
        for key in values:
            if isinstance(stored.get(key), int) and stored[key] > 0:
                values[key] = stored[key]
    return values


async def ai_limits() -> dict[str, int]:
    global _cache
    if _cache and time.monotonic() - _cache[0] < CACHE_SECONDS:
        return _cache[1]
    try:
        async with connect() as conn:
            stored = (await conn.execute(text("SELECT value FROM system_settings WHERE key = :k"), {"k": LIMITS_KEY})).scalar()
    except Exception:  # noqa: BLE001 - DB lỗi: dùng giá trị mặc định
        stored = None
    values = merge(stored)
    _cache = (time.monotonic(), values)
    return values


async def save_ai_limits(values: dict[str, int], user_id: str) -> dict[str, int]:
    global _cache
    merged = merge(values)
    async with transaction() as conn:
        await conn.execute(
            text(
                """
                INSERT INTO system_settings (key, value, updated_by, updated_at) VALUES (:k, CAST(:v AS jsonb), :u, :now)
                ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at
                """
            ),
            {"k": LIMITS_KEY, "v": json.dumps(merged), "u": user_id, "now": datetime.now(timezone.utc).replace(tzinfo=None)},
        )
    _cache = None
    return merged
