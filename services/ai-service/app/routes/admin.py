"""Thống kê và cấu hình AI cho Admin.

GET /api/ai/admin/stats?days=14   số lượt / ngày theo chức năng, token, tỷ lệ lỗi, độ trễ TB, đánh giá 👍/👎,
                                  tác vụ sinh nội dung, mức dùng theo khóa (kèm trạng thái bật/tắt AI)
GET /api/ai/admin/settings        hạn mức / ngày hiện tại
PUT /api/ai/admin/settings        {tutor_daily_limit, generate_daily_limit}
(Bật / tắt AI theo khóa dùng PUT /api/courses/:id {ai_enabled} của lms-api, nơi đã phát realtime cho sinh viên.)
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import text

from ..db import connect
from ..deps.auth import CurrentUser, current_user
from ..system_settings import ai_limits, defaults, save_ai_limits

router = APIRouter(prefix="/api/ai/admin", tags=["admin"])
ERROR_STATUSES = ("ERROR", "INVALID")


def require_admin(user: CurrentUser = Depends(current_user)) -> CurrentUser:
    if user.role != "ADMIN":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Chỉ quản trị viên được xem thống kê AI.")
    return user


class LimitsBody(BaseModel):
    tutor_daily_limit: int = Field(ge=1, le=1000)
    generate_daily_limit: int = Field(ge=1, le=1000)


def rate(part: int, total: int) -> float | None:
    return round(part / total, 4) if total else None


@router.get("/stats")
async def stats(days: int = Query(14, ge=1, le=90), _admin: CurrentUser = Depends(require_admin)) -> dict:
    since = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=days)
    params = {"since": since, "errors": list(ERROR_STATUSES)}
    async with connect() as conn:
        daily = (await conn.execute(
            text(
                """
                SELECT to_char(date_trunc('day', created_at + interval '7 hours'), 'YYYY-MM-DD') AS day, feature, COUNT(*) AS calls,
                       COUNT(*) FILTER (WHERE status = ANY(:errors)) AS errors
                FROM ai_usage_logs WHERE created_at >= :since GROUP BY 1, 2 ORDER BY 1, 2
                """
            ),
            params,
        )).mappings().all()
        features = (await conn.execute(
            text(
                """
                SELECT feature, COUNT(*) AS calls, COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
                       COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
                       COUNT(*) FILTER (WHERE status = ANY(:errors)) AS errors, ROUND(AVG(latency_ms)) AS avg_latency_ms,
                       COUNT(DISTINCT user_id) AS users
                FROM ai_usage_logs WHERE created_at >= :since GROUP BY feature ORDER BY calls DESC
                """
            ),
            params,
        )).mappings().all()
        feedback = (await conn.execute(
            text(
                """
                SELECT COUNT(*) FILTER (WHERE feedback = 1) AS up, COUNT(*) FILTER (WHERE feedback = -1) AS down,
                       COUNT(*) FILTER (WHERE sender::text <> 'USER') AS answers
                FROM ai_tutor_messages WHERE created_at >= :since
                """
            ),
            params,
        )).mappings().first()
        generation = (await conn.execute(
            text("SELECT kind, status, COUNT(*) AS n FROM ai_generated_contents WHERE created_at >= :since GROUP BY 1, 2 ORDER BY 1, 2"),
            params,
        )).mappings().all()
        courses = (await conn.execute(
            text(
                """
                SELECT c.id, c.title, c.course_code, c.ai_enabled, COUNT(l.id) AS calls,
                       COUNT(l.id) FILTER (WHERE l.status = ANY(:errors)) AS errors
                FROM courses c LEFT JOIN ai_usage_logs l ON l.course_id = c.id AND l.created_at >= :since
                GROUP BY c.id ORDER BY calls DESC, c.title LIMIT 50
                """
            ),
            params,
        )).mappings().all()
    total_calls = sum(int(row["calls"]) for row in features)
    total_errors = sum(int(row["errors"]) for row in features)
    up, down = int(feedback["up"] or 0), int(feedback["down"] or 0)
    return {"success": True, "data": {
        "days": days,
        "summary": {
            "calls": total_calls,
            "errors": total_errors,
            "error_rate": rate(total_errors, total_calls),
            "prompt_tokens": sum(int(row["prompt_tokens"]) for row in features),
            "completion_tokens": sum(int(row["completion_tokens"]) for row in features),
            "feedback_up": up,
            "feedback_down": down,
            "satisfaction": rate(up, up + down),
            "tutor_answers": int(feedback["answers"] or 0),
        },
        "features": [{**dict(row), "error_rate": rate(int(row["errors"]), int(row["calls"]))} for row in features],
        "daily": [dict(row) for row in daily],
        "generation": [dict(row) for row in generation],
        "courses": [dict(row) for row in courses],
        "limits": await ai_limits(),
    }}


@router.get("/settings")
async def get_settings_route(_admin: CurrentUser = Depends(require_admin)) -> dict:
    return {"success": True, "data": {"limits": await ai_limits(), "defaults": defaults()}}


@router.put("/settings")
async def put_settings(body: LimitsBody, admin: CurrentUser = Depends(require_admin)) -> dict:
    return {"success": True, "data": {"limits": await save_ai_limits(body.model_dump(), admin.id)}}
