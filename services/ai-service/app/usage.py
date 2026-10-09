"""Ghi AI_Usage_Logs: mỗi lần dùng chức năng AI (không lưu nội dung câu hỏi)."""

from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone

from sqlalchemy import text

from .db import transaction

log = logging.getLogger(__name__)


async def log_usage(
    feature: str,
    status: str,
    *,
    user_id: str | None = None,
    course_id: str | None = None,
    provider: str | None = None,
    model: str | None = None,
    usage: dict | None = None,
    latency_ms: int | None = None,
    error: str | None = None,
) -> None:
    try:
        async with transaction() as conn:
            await conn.execute(
                text(
                    """
                    INSERT INTO ai_usage_logs (id, user_id, course_id, feature, provider, model, status, prompt_tokens, completion_tokens, latency_ms, error, created_at)
                    VALUES (:id, :user_id, :course_id, :feature, :provider, :model, :status, :prompt, :completion, :latency, :error, :now)
                    """
                ),
                {
                    "id": str(uuid.uuid4()),
                    "user_id": user_id,
                    "course_id": course_id,
                    "feature": feature,
                    "provider": provider,
                    "model": model,
                    "status": status,
                    "prompt": (usage or {}).get("prompt_tokens"),
                    "completion": (usage or {}).get("completion_tokens"),
                    "latency": latency_ms,
                    "error": (error or "")[:2000] or None,
                    "now": datetime.now(timezone.utc).replace(tzinfo=None),
                },
            )
    except Exception as exc:  # noqa: BLE001 - nhật ký không được làm hỏng chức năng chính
        log.warning("Usage log failed: %s", exc)
