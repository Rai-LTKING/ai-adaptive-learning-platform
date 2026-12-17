"""Tính nguy cơ cho sinh viên của một khóa, lưu lịch sử, cập nhật bản chụp, cảnh báo giảng viên realtime.

Được gọi bởi: job ban đêm và nút "Tính lại" (analytics-service), sự kiện chấm điểm (debounce ở
analytics-service). Sinh viên không bao giờ nhận xác suất thô: chỉ giảng viên / admin thấy các cột risk.
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
import uuid
from datetime import datetime, timezone

import numpy as np
import pandas as pd
from redis.asyncio import Redis
from sqlalchemy import text

from ml.features import RAW_COLUMNS, derive_features

from .. import realtime
from ..config import get_settings
from ..db import connect, transaction
from .features_lms import CourseContext, build_raw, course_context, load_course_tables, today_vn
from .model import RiskModels, load_models
from .rules import (
    HYSTERESIS_MARGIN,
    MIN_DAYS,
    RULE_MODEL_VERSION,
    apply_hysteresis,
    fallback_reason,
    level_for,
    nearest_cutoff,
    projected_completion,
    rank,
    reasons,
    rule_based_level,
    rule_floor,
    should_alert,
)

log = logging.getLogger(__name__)

INSUFFICIENT = [{"code": "INSUFFICIENT_DATA", "feature": None, "text": f"Chưa đủ dữ liệu (cần ít nhất {MIN_DAYS} ngày học)", "severity": 0}]
LEVEL_VI = {"HIGH": "nguy cơ cao", "MEDIUM": "nguy cơ trung bình"}

_redis: Redis | None = None


class RiskUnavailable(RuntimeError):
    pass


def _cache() -> Redis:
    global _redis
    if _redis is None:
        _redis = Redis.from_url(get_settings().collab_sync_redis_url, socket_connect_timeout=2)
    return _redis


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _naive(value: datetime) -> datetime:
    return value.astimezone(timezone.utc).replace(tzinfo=None)


def _num(value) -> float | None:
    if value is None or (isinstance(value, float) and np.isnan(value)):
        return None
    return round(float(value), 4)


async def _previous_state(course_id: str) -> dict[str, dict]:
    async with connect() as conn:
        rows = (await conn.execute(
            text(
                """
                SELECT user_id, risk_level::text AS risk_level, risk_below_count, risk_alerted_level::text AS risk_alerted_level,
                       risk_alerted_at, engagement_score
                FROM student_course_metrics WHERE course_id = :c
                """
            ),
            {"c": course_id},
        )).mappings().all()
    return {row["user_id"]: dict(row) for row in rows}


def evaluate(course: CourseContext, raw: pd.DataFrame, models: RiskModels, previous: dict[str, dict], now: datetime) -> list[dict]:
    """Hàm thuần (trừ mô hình): kết quả cho từng SV. raw = build_raw(...) của cả lớp."""
    today = today_vn(now)
    features = derive_features(raw[RAW_COLUMNS]).reset_index(drop=True)
    raw = raw.reset_index(drop=True)
    # Khóa mới chạy dưới 7 ngày: phân vị trong lớp chưa có ý nghĩa.
    course_days = (today - course.start_date).days + 1 if course.start_date else int(raw["days_enrolled"].max())
    class_size = len(raw)
    results: list[dict] = []
    for index, row in raw.iterrows():
        state = previous.get(row["user_id"], {})
        prev_level = state.get("risk_level")
        projected = projected_completion(row["progress_percentage"], int(row["lessons_completed_14d"]), course.total_lessons, today, course.end_date)
        cutoff = nearest_cutoff(row["days_enrolled"], models.cutoffs) if course_days >= MIN_DAYS else None
        base = {"user_id": row["user_id"], "full_name": row["full_name"], "previous_level": prev_level, "projected_completion": projected}
        if cutoff is None:
            # Chưa đủ dữ liệu cho mô hình ML: vẫn đánh giá bằng luật (không học nhiều ngày, bỏ bài, điểm thấp)
            # để cảnh báo sớm không bị "trống" suốt tuần đầu. Không có xác suất nên không ghi lịch sử dự đoán.
            level = rule_based_level(row.to_dict())
            factors = reasons(row.to_dict(), features.iloc[index].to_dict(), class_size) if level != "LOW" else []
            if level != "LOW" and not factors:
                factors = INSUFFICIENT
            alerted_at = state.get("risk_alerted_at")
            if alerted_at is not None and alerted_at.tzinfo is None:
                alerted_at = alerted_at.replace(tzinfo=timezone.utc)
            results.append({**base, "risk_level": level, "dropout": None, "performance": None, "cutoff": None,
                            "factors": factors, "below_count": 0, "rule_based": True,
                            "alert": should_alert(prev_level, level, state.get("risk_alerted_level"), alerted_at, now),
                            "features": None})
            continue
        X = features.iloc[[index]]
        dropout = float(models.predict("dropout", cutoff, X)[0])
        performance = float(models.predict("performance", cutoff, X)[0])
        d_t, p_t = models.thresholds["dropout"][cutoff], models.thresholds["performance"][cutoff]
        raw_level = level_for(dropout, performance, d_t, p_t)
        sticky = level_for(dropout, performance, d_t, p_t, margin=HYSTERESIS_MARGIN)
        level, below = apply_hysteresis(prev_level, raw_level, sticky, int(state.get("risk_below_count") or 0))
        level = rule_floor(level, row.to_dict())
        alerted_at = state.get("risk_alerted_at")
        if alerted_at is not None and alerted_at.tzinfo is None:
            alerted_at = alerted_at.replace(tzinfo=timezone.utc)
        feature_row = {k: _num(v) for k, v in features.iloc[index].items()}
        factors = reasons(row.to_dict(), features.iloc[index].to_dict(), class_size)
        if not factors and level in ("MEDIUM", "HIGH"):
            factors = [fallback_reason(features.iloc[index].to_dict(), class_size)]
        results.append({
            **base,
            "risk_level": level,
            "dropout": round(dropout, 4),
            "performance": round(performance, 4),
            "cutoff": cutoff,
            "factors": factors,
            "below_count": below,
            "alert": should_alert(prev_level, level, state.get("risk_alerted_level"), alerted_at, now),
            "features": feature_row,
            "engagement": float(state.get("engagement_score") or 0),
        })
    return results


async def _persist(course: CourseContext, results: list[dict], models: RiskModels, now: datetime) -> dict[str, str]:
    """Ghi lịch sử dự đoán và bản chụp. Trả về user_id -> prediction_id."""
    stamp = _naive(now)
    prediction_ids: dict[str, str] = {}
    async with transaction() as conn:
        for result in results:
            if result["risk_level"] is not None and result["dropout"] is not None:
                prediction_id = str(uuid.uuid4())
                prediction_ids[result["user_id"]] = prediction_id
                await conn.execute(
                    text(
                        """
                        INSERT INTO ai_analytics_predictions (id, user_id, course_id, dropout_risk_score, performance_risk_score,
                            predicted_performance, engagement_score, risk_level, model_version, cutoff_day, features, top_factors, computed_at)
                        VALUES (:id, :u, :c, :dropout, :performance, :predicted, :engagement, CAST(:level AS "RiskLevel"), :version, :cutoff,
                            CAST(:features AS JSONB), CAST(:factors AS JSONB), :now)
                        """
                    ),
                    {
                        "id": prediction_id, "u": result["user_id"], "c": course.id, "dropout": result["dropout"],
                        "performance": result["performance"], "predicted": round(1 - result["performance"], 4),
                        "engagement": result["engagement"], "level": result["risk_level"], "version": models.version,
                        "cutoff": result["cutoff"], "features": json.dumps(result["features"]),
                        "factors": json.dumps(result["factors"], ensure_ascii=False), "now": stamp,
                    },
                )
            await conn.execute(
                text(
                    """
                    INSERT INTO student_course_metrics (id, user_id, course_id, dropout_risk, performance_risk, risk_level, risk_factors,
                        risk_model_version, risk_updated_at, risk_below_count, projected_completion, risk_alerted_level, risk_alerted_at,
                        computed_at, updated_at)
                    VALUES (:id, :u, :c, :dropout, :performance, CAST(:level AS "RiskLevel"), CAST(:factors AS JSONB), :version, :now,
                        :below, :projected, CASE WHEN :alert THEN CAST(:level AS "RiskLevel") END, CASE WHEN :alert THEN CAST(:now AS TIMESTAMP) END,
                        :now, :now)
                    ON CONFLICT (user_id, course_id) DO UPDATE SET
                        dropout_risk = EXCLUDED.dropout_risk, performance_risk = EXCLUDED.performance_risk,
                        risk_level = EXCLUDED.risk_level, risk_factors = EXCLUDED.risk_factors,
                        risk_model_version = EXCLUDED.risk_model_version, risk_updated_at = EXCLUDED.risk_updated_at,
                        risk_below_count = EXCLUDED.risk_below_count, projected_completion = EXCLUDED.projected_completion,
                        risk_alerted_level = CASE WHEN :alert THEN EXCLUDED.risk_alerted_level ELSE student_course_metrics.risk_alerted_level END,
                        risk_alerted_at = CASE WHEN :alert THEN EXCLUDED.risk_alerted_at ELSE student_course_metrics.risk_alerted_at END,
                        updated_at = EXCLUDED.updated_at
                    """
                ),
                {
                    "id": str(uuid.uuid4()), "u": result["user_id"], "c": course.id, "dropout": result["dropout"],
                    "performance": result["performance"], "level": result["risk_level"],
                    "factors": json.dumps(result["factors"], ensure_ascii=False), "version": (RULE_MODEL_VERSION if result.get("rule_based") else models.version) if result["risk_level"] else None,
                    "now": stamp, "below": result["below_count"], "projected": result["projected_completion"], "alert": result["alert"],
                },
            )
    return prediction_ids


def alert_message(course_title: str, alerts: list[dict]) -> tuple[str, str]:
    """Một thông báo gộp cho cả lớp (hàm thuần)."""
    parts = []
    for level in ("HIGH", "MEDIUM"):
        names = [a["full_name"] for a in alerts if a["risk_level"] == level]
        if names:
            shown = ", ".join(names[:5]) + (f" và {len(names) - 5} SV khác" if len(names) > 5 else "")
            parts.append(f"{len(names)} SV chuyển sang {LEVEL_VI[level]}: {shown}")
    title = f"Cảnh báo nguy cơ: {len(alerts)} sinh viên lớp {course_title}"
    return title[:255], ". ".join(parts) + ". Xem lý do và xử lý trong tab Phân tích học tập."


async def _notify_instructor(course: CourseContext, alerts: list[dict]) -> None:
    if not alerts:
        return
    title, message = alert_message(course.title, alerts)
    level = "HIGH" if any(a["risk_level"] == "HIGH" for a in alerts) else "MEDIUM"
    row = {
        "id": str(uuid.uuid4()), "user_id": course.instructor_id, "title": title, "message": message, "type": "AI_ALERT",
        "link_url": f"/courses/{course.id}?tab=analytics&risk={level}", "is_read": False, "created_at": _naive(utc_now()),
    }
    async with transaction() as conn:
        await conn.execute(
            text(
                """
                INSERT INTO notifications (id, user_id, title, message, type, link_url, is_read, created_at)
                VALUES (:id, :user_id, :title, :message, CAST(:type AS "NotificationType"), :link_url, :is_read, :created_at)
                """
            ),
            row,
        )
    await realtime.publish(realtime.user_room(course.instructor_id), "notification:new", {**row, "created_at": row["created_at"].isoformat() + "Z"})


def summarize(results: list[dict]) -> dict[str, int]:
    summary = {"HIGH": 0, "MEDIUM": 0, "LOW": 0, "INSUFFICIENT": 0}
    for result in results:
        summary[result["risk_level"] or "INSUFFICIENT"] += 1
    return summary


_locks: dict[str, asyncio.Lock] = {}


async def recompute_course(course_id: str, user_ids: list[str] | None = None, now: datetime | None = None) -> dict:
    """Các lần tính của cùng một khóa chạy lần lượt: hai lần chạy song song sẽ cùng thấy mức cũ và báo trùng."""
    lock = _locks.setdefault(course_id, asyncio.Lock())
    async with lock:
        return await _recompute_course(course_id, set(user_ids) if user_ids else None, now)


async def _recompute_course(course_id: str, user_ids: set[str] | None, now: datetime | None) -> dict:
    models = load_models()
    if models is None:
        raise RiskUnavailable("Chưa có mô hình nguy cơ: chạy `python -m ml.train` trong services/ai-service.")
    started = time.perf_counter()
    now = now or utc_now()
    async with connect() as conn:
        course = await course_context(conn, course_id)
    if course is None:
        return {"course_id": course_id, "students": 0, "alerts": 0, "summary": summarize([])}
    tables = await load_course_tables(course_id)
    raw = build_raw(course, tables, today_vn(now))
    if raw.empty:
        return {"course_id": course_id, "students": 0, "alerts": 0, "summary": summarize([])}

    results = evaluate(course, raw, models, await _previous_state(course_id), now)
    if user_ids:
        # Sau khi chấm điểm chỉ cập nhật SV vừa có điểm (phân vị vẫn tính trên cả lớp); SV khác giữ nguyên bộ
        # đếm chống đổi mức, không bị coi là "thêm một lần tính".
        results = [r for r in results if r["user_id"] in user_ids]
    prediction_ids = await _persist(course, results, models, now)
    alerts = [r for r in results if r["alert"]]
    await _notify_instructor(course, alerts)

    try:
        await _cache().delete(f"analytics:course:{course_id}:students", f"analytics:course:{course_id}:overview")
    except Exception:  # noqa: BLE001
        pass
    computed_at = now.isoformat().replace("+00:00", "Z")
    await realtime.publish(realtime.staff_room(course_id), "risk:updated", {
        "courseId": course_id,
        "computed_at": computed_at,
        "model_version": models.version,
        "partial": bool(user_ids),
        "summary": summarize(results),
        "students": [
            {
                "user_id": r["user_id"], "risk_level": r["risk_level"], "previous_level": r["previous_level"],
                "dropout_risk": r["dropout"], "performance_risk": r["performance"], "risk_factors": r["factors"],
                "projected_completion": r["projected_completion"], "prediction_id": prediction_ids.get(r["user_id"]),
                "risk_updated_at": computed_at,
            }
            for r in results
        ],
    })
    elapsed = int((time.perf_counter() - started) * 1000)
    log.info("Risk %s: %d SV, %d cảnh báo, %s (%dms)", course_id[:8], len(results), len(alerts), summarize(results), elapsed)
    return {"course_id": course_id, "students": len(results), "alerts": len(alerts), "summary": summarize(results), "elapsed_ms": elapsed}


async def courses_with_students() -> list[str]:
    async with connect() as conn:
        rows = await conn.execute(
            text(
                """
                SELECT DISTINCT e.course_id FROM enrollments e
                JOIN users u ON u.id = e.user_id
                JOIN courses c ON c.id = e.course_id
                WHERE e.status::text <> 'DROPPED' AND u.role::text = 'STUDENT'
                  AND c.status::text = 'PUBLISHED' AND c.deleted_at IS NULL
                """
            )
        )
        return [row[0] for row in rows.all()]
