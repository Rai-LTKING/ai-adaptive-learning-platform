from datetime import date, datetime, timedelta, timezone

import numpy as np
import pandas as pd
import pytest

from app.risk.features_lms import CourseContext, build_raw
from app.risk.model import RiskModels
from app.risk.rules import (
    Thresholds,
    apply_hysteresis,
    fallback_reason,
    level_for,
    nearest_cutoff,
    projected_completion,
    reasons,
    rule_based_level,
    rule_floor,
    should_alert,
)
from app.risk.service import alert_message, evaluate, summarize
from ml.features import FEATURE_COLUMNS, RAW_COLUMNS, derive_features

D = Thresholds(medium=0.15, high=0.25)
P = Thresholds(medium=0.25, high=0.55)
NOW = datetime(2026, 10, 9, 5, 0, tzinfo=timezone.utc)  # 12:00 giờ Việt Nam


def test_cutoff_choice_and_cold_start():
    assert nearest_cutoff(5, [28, 56, 84]) is None
    assert nearest_cutoff(7, [28, 56, 84]) == 28
    assert nearest_cutoff(42, [28, 56, 84]) == 28   # hòa -> mốc sớm hơn
    assert nearest_cutoff(43, [28, 56, 84]) == 56
    assert nearest_cutoff(200, [28, 56, 84]) == 84


def test_level_uses_either_probability():
    assert level_for(0.30, 0.10, D, P) == "HIGH"
    assert level_for(0.05, 0.60, D, P) == "HIGH"
    assert level_for(0.16, 0.10, D, P) == "MEDIUM"
    assert level_for(0.05, None, D, P) == "LOW"
    assert level_for(0.11, 0.10, D, P, margin=0.05) == "MEDIUM"  # sát ngưỡng medium


def test_hysteresis_raises_immediately_and_lowers_after_two_clear_runs():
    assert apply_hysteresis("LOW", "HIGH", "HIGH", 0) == ("HIGH", 0)
    assert apply_hysteresis(None, "MEDIUM", "MEDIUM", 0) == ("MEDIUM", 0)
    # còn sát ngưỡng cũ: giữ HIGH, đếm lại
    assert apply_hysteresis("HIGH", "MEDIUM", "HIGH", 1) == ("HIGH", 0)
    # thấp hơn rõ: lần 1 giữ, lần 2 mới hạ
    assert apply_hysteresis("HIGH", "LOW", "LOW", 0) == ("HIGH", 1)
    assert apply_hysteresis("HIGH", "LOW", "MEDIUM", 1) == ("LOW", 0)


def test_alert_only_when_level_rises_with_seven_day_cooldown():
    assert should_alert("LOW", "HIGH", None, None, NOW)
    assert not should_alert("HIGH", "HIGH", "HIGH", NOW - timedelta(days=30), NOW)       # không tăng
    assert not should_alert("MEDIUM", "LOW", None, None, NOW)
    assert not should_alert("LOW", "MEDIUM", "MEDIUM", NOW - timedelta(days=3), NOW)     # đang trong 7 ngày
    assert should_alert("LOW", "MEDIUM", "MEDIUM", NOW - timedelta(days=8), NOW)
    assert should_alert("MEDIUM", "HIGH", "MEDIUM", NOW - timedelta(days=1), NOW)        # tiếp tục tăng


def test_projected_completion():
    assert projected_completion(40, 3, 10, date(2026, 10, 1), date(2026, 10, 15)) == pytest.approx(70.0)
    assert projected_completion(40, 0, 10, date(2026, 10, 1), date(2026, 10, 15)) == 40.0
    assert projected_completion(90, 14, 10, date(2026, 10, 1), date(2026, 12, 1)) == 100.0
    assert projected_completion(40, 3, 10, date(2026, 10, 1), None) is None


def _raw_row(**overrides) -> dict:
    row = {"days_enrolled": 30, "days_since_last_activity": 1.0, "due_count": 3, "submitted_count": 3, "on_time_count": 3,
           "score_mean": 80.0, "score_first": np.nan, "score_last": np.nan, "active_days": 20, "events_last14": 50, "events_prev14": 50}
    row.update(overrides)
    return row


def test_rule_based_level_for_students_without_enough_data():
    assert rule_based_level(_raw_row(days_enrolled=5, due_count=0, submitted_count=0)) == "LOW"
    assert rule_based_level(_raw_row(days_enrolled=5, days_since_last_activity=np.nan)) == "HIGH"   # chưa từng vào học
    assert rule_based_level(_raw_row(days_enrolled=2, days_since_last_activity=np.nan, due_count=0, submitted_count=0)) == "LOW"
    assert rule_based_level(_raw_row(days_enrolled=6, days_since_last_activity=8.0)) == "HIGH"      # 7 ngày không học
    assert rule_based_level(_raw_row(days_enrolled=6, days_since_last_activity=5.0)) == "MEDIUM"    # 4 ngày không học
    assert rule_based_level(_raw_row(due_count=2, submitted_count=0)) == "HIGH"                     # nộp < 50%
    assert rule_based_level(_raw_row(due_count=3, submitted_count=2)) == "MEDIUM"                   # còn bài chưa nộp
    assert rule_based_level(_raw_row(score_mean=40.0)) == "MEDIUM"                                  # điểm TB < 5/10


def test_reasons_are_vietnamese_sorted_and_capped():
    raw = _raw_row(days_since_last_activity=11.0, submitted_count=1, on_time_count=0, score_mean=42.0, events_last14=2, events_prev14=60)
    features = {"pct_avg_score": 0.1, "pct_active_days": 0.2, "active_days_ratio": 0.3, "pct_events": 0.2}
    items = reasons(raw, features, class_size=20)
    assert len(items) == 3
    assert items[0]["text"] == "10 ngày chưa vào học"
    texts = [i["text"] for i in reasons(raw, features, 20) + reasons(raw, features, 2)]
    assert "Chưa nộp 2/3 bài đã tới hạn" in texts
    assert any(t.startswith("Điểm TB 4,2/10") for t in texts)
    assert [i["severity"] for i in items] == sorted((i["severity"] for i in items), reverse=True)
    assert reasons(_raw_row(), {"pct_avg_score": 0.8, "pct_active_days": 0.7, "pct_events": 0.6}, 20) == []
    never = reasons(_raw_row(days_since_last_activity=np.nan), {}, 20)
    assert never[0]["code"] == "NEVER_ACTIVE"


# ---------------------------------------------------------------- dựng feature từ bảng LMS

COURSE = CourseContext(id="c1", title="Phân tích dữ liệu", instructor_id="t1", start_date=date(2026, 9, 1), end_date=date(2026, 12, 1),
                       total_lessons=10, available_types=5)


def _utc(local: str) -> datetime:
    """Giờ Việt Nam -> datetime UTC không múi giờ (cách Prisma lưu)."""
    return (datetime.fromisoformat(local) - timedelta(hours=7))


def _tables() -> dict[str, pd.DataFrame]:
    students = pd.DataFrame([
        {"user_id": "s1", "enrolled_at": _utc("2026-08-25T09:00:00"), "progress_percentage": 50.0, "full_name": "An"},
        {"user_id": "s2", "enrolled_at": _utc("2026-10-05T09:00:00"), "progress_percentage": 0.0, "full_name": "Bình"},
    ])
    daily_rows = []
    for day in range(1, 39):  # s1 học mỗi ngày từ 01/09 tới 08/10
        d = date(2026, 9, 1) + timedelta(days=day - 1)
        daily_rows.append({"user_id": "s1", "date": d, "events": 10, "active_minutes": 20, "video_seconds": 0, "lesson_views": 2,
                           "lessons_completed": 1 if day % 7 == 0 else 0, "materials_opened": 1, "quiz_starts": 0, "quiz_submits": 0,
                           "assignment_submits": 0, "collab_actions": 0})
    daily_rows.append({"user_id": "s1", "date": date(2026, 8, 30), "events": 99, "active_minutes": 5, "video_seconds": 0, "lesson_views": 1,
                       "lessons_completed": 0, "materials_opened": 0, "quiz_starts": 0, "quiz_submits": 0, "assignment_submits": 0, "collab_actions": 0})
    due = pd.DataFrame([
        {"item_id": "A:1", "due_date": _utc("2026-09-20T23:00:00"), "user_id": "s1", "submitted_at": _utc("2026-09-19T10:00:00")},
        {"item_id": "A:2", "due_date": _utc("2026-10-04T23:00:00"), "user_id": "s1", "submitted_at": _utc("2026-10-05T08:00:00")},
        {"item_id": "Q:3", "due_date": _utc("2026-10-07T23:00:00"), "user_id": None, "submitted_at": None},
    ])
    grades = pd.DataFrame([
        {"user_id": "s1", "score": 90.0, "graded_at": _utc("2026-09-22T10:00:00")},
        {"user_id": "s1", "score": 60.0, "graded_at": _utc("2026-10-06T10:00:00")},
    ])
    return {"students": students, "daily": pd.DataFrame(daily_rows), "due": due, "grades": grades}


def test_build_raw_matches_oulad_definitions():
    raw = build_raw(COURSE, _tables(), date(2026, 10, 9)).set_index("user_id")
    s1, s2 = raw.loc["s1"], raw.loc["s2"]
    # cửa sổ bắt đầu từ ngày khai giảng (01/09), mốc = đầu ngày 10/10
    assert s1["days_enrolled"] == 39 and s1["registration_lead_days"] == 7
    assert s1["events_total"] == 380 and s1["active_days"] == 38      # hoạt động 30/08 (trước khai giảng) không tính
    assert s1["days_since_last_activity"] == 2                          # học lần cuối 08/10
    assert s1["events_last14"] == 130 and s1["events_prev14"] == 140
    assert (s1["due_count"], s1["submitted_count"], s1["on_time_count"]) == (3, 2, 1)
    assert s1["score_mean"] == 75 and (s1["score_first"], s1["score_last"]) == (90, 60)
    assert s1["types_used"] == 2 and s1["types_available"] == 5
    # ghi danh 05/10: chỉ bài tới hạn sau ngày ghi danh, chưa hoạt động
    assert s2["days_enrolled"] == 5 and s2["due_count"] == 1 and np.isnan(s2["days_since_last_activity"])
    assert s2["registration_lead_days"] == -34
    features = derive_features(raw.reset_index()[RAW_COLUMNS])
    assert list(features.columns) == FEATURE_COLUMNS and len(features) == 2


class FakeModel:
    def __init__(self, value: float):
        self.value = value

    def predict_proba(self, X):
        return np.tile([1 - self.value, self.value], (len(X), 1))


def _models(dropout: float, performance: float) -> RiskModels:
    from ml.features import MODEL_FEATURES

    return RiskModels(
        version="test", features=MODEL_FEATURES, cutoffs=[28, 56, 84],
        models={"dropout": {c: FakeModel(dropout) for c in (28, 56, 84)}, "performance": {c: FakeModel(performance) for c in (28, 56, 84)}},
        thresholds={"dropout": {c: D for c in (28, 56, 84)}, "performance": {c: P for c in (28, 56, 84)}},
    )


def test_evaluate_applies_cold_start_levels_and_alerts():
    raw = build_raw(COURSE, _tables(), date(2026, 10, 9))
    results = {r["user_id"]: r for r in evaluate(COURSE, raw, _models(0.3, 0.2), {"s1": {"risk_level": "LOW"}}, NOW)}
    # s2 mới ghi danh 5 ngày (chưa đủ cho mô hình) nhưng chưa từng vào học: luật vẫn cảnh báo, không có xác suất.
    s2 = results["s2"]
    assert s2["risk_level"] == "HIGH" and s2["rule_based"] and s2["dropout"] is None and s2["cutoff"] is None
    assert s2["factors"][0]["code"] == "NEVER_ACTIVE" and s2["alert"]
    s1 = results["s1"]
    assert s1["risk_level"] == "HIGH" and s1["cutoff"] == 28 and s1["alert"]
    assert s1["projected_completion"] is not None
    assert summarize(list(results.values())) == {"HIGH": 2, "MEDIUM": 0, "LOW": 0, "INSUFFICIENT": 0}
    # đã HIGH từ trước: không báo lại
    again = evaluate(COURSE, raw, _models(0.3, 0.2), {"s1": {"risk_level": "HIGH", "risk_alerted_level": "HIGH", "risk_alerted_at": NOW}}, NOW)
    assert not next(r for r in again if r["user_id"] == "s1")["alert"]


def test_alert_message_groups_by_level():
    title, message = alert_message("Phân tích dữ liệu", [
        {"full_name": "An", "risk_level": "HIGH"}, {"full_name": "Bình", "risk_level": "MEDIUM"}, {"full_name": "Chi", "risk_level": "HIGH"},
    ])
    assert title == "Cảnh báo nguy cơ: 3 sinh viên lớp Phân tích dữ liệu"
    assert message.startswith("2 SV chuyển sang nguy cơ cao: An, Chi. 1 SV chuyển sang nguy cơ trung bình: Bình.")


def test_flagged_students_always_get_a_reason():
    reason = fallback_reason({"pct_active_days": 0.35, "pct_events": 0.6, "pct_avg_score": float("nan")}, class_size=20)
    assert reason["text"] == "Số ngày học thấp hơn 65% lớp"
    assert fallback_reason({"pct_events": 0.4}, class_size=2)["code"] == "COMBINED"
    assert fallback_reason({"pct_events": 0.7}, class_size=20)["code"] == "COMBINED"


def test_rule_floor_keeps_clear_high_signals_over_the_model():
    assert rule_floor("LOW", _raw_row(days_since_last_activity=np.nan)) == "HIGH"      # chưa từng vào học
    assert rule_floor("MEDIUM", _raw_row(days_since_last_activity=9.0)) == "HIGH"      # nghỉ >= 7 ngày
    assert rule_floor("LOW", _raw_row(due_count=3, submitted_count=2)) == "LOW"        # tín hiệu MEDIUM: để mô hình quyết
    assert rule_floor("MEDIUM", _raw_row()) == "MEDIUM"


def test_evaluate_does_not_rate_a_never_active_student_as_stable():
    raw = build_raw(COURSE, _tables(), date(2026, 10, 9))
    raw.loc[raw["user_id"] == "s1" if "user_id" in raw.columns else raw.index == "s1", "days_since_last_activity"] = np.nan
    results = {r["user_id"]: r for r in evaluate(COURSE, raw, _models(0.01, 0.01), {}, NOW)}
    s1 = results["s1"]
    assert s1["cutoff"] == 28 and s1["risk_level"] == "HIGH"
    assert s1["factors"] and s1["factors"][0]["code"] == "NEVER_ACTIVE"
