import math

import numpy as np
import pandas as pd

from ml.features import FEATURE_COLUMNS, RAW_COLUMNS, derive_features
from ml.oulad import OuladTables, raw_aggregates

M, P = "AAA", "2014J"


def tables() -> OuladTables:
    """3 sinh viên của 1 học phần:
    - 1: học đều, nộp đúng hạn, có hoạt động SAU mốc (không được tính)
    - 2: rút khỏi học phần ở ngày 40 (sau mốc 28) -> dropout = 1
    - 3: rút ở ngày 10 (trước mốc 28) -> bị loại khỏi mẫu
    """
    registration = pd.DataFrame({
        "code_module": [M] * 3, "code_presentation": [P] * 3, "id_student": [1, 2, 3],
        "date_registration": [-30, -5, -10], "date_unregistration": [np.nan, 40, 10],
    })
    info = pd.DataFrame({"code_module": [M] * 3, "code_presentation": [P] * 3, "id_student": [1, 2, 3], "final_result": ["Pass", "Withdrawn", "Withdrawn"]})
    assessments = pd.DataFrame({
        "code_module": [M] * 3, "code_presentation": [P] * 3, "id_assessment": [10, 11, 12],
        "assessment_type": ["TMA", "TMA", "Exam"], "date": [20, 50, 200], "weight": [10, 10, 100],
    })
    student_assessment = pd.DataFrame({
        "id_assessment": [10, 11, 10], "id_student": [1, 1, 2], "date_submitted": [18, 49, 25], "is_banked": [0, 0, 0], "score": [80, 90, 40],
    })
    daily = pd.DataFrame({
        "code_module": [M] * 7, "code_presentation": [P] * 7,
        "id_student": [1, 1, 1, 1, 2, 2, 3],
        "date": [-20, 2, 15, 60, 1, 3, 1],   # -20: trước ngày bắt đầu; 60: sau mốc 28
        "sum_click": [100, 10, 20, 999, 5, 5, 7],
    })
    daily_types = daily.assign(activity_type=["forum", "resource", "quiz", "url", "resource", "resource", "resource"])[["code_module", "code_presentation", "id_student", "date", "activity_type"]]
    vle = pd.DataFrame({"id_site": [1, 2, 3, 4], "code_module": [M] * 4, "code_presentation": [P] * 4, "activity_type": ["forum", "resource", "quiz", "url"]})
    courses = pd.DataFrame({"code_module": [M], "code_presentation": [P], "module_presentation_length": [240]})
    return OuladTables(courses, assessments, vle, info, registration, student_assessment, daily, daily_types)


def test_population_excludes_students_who_already_withdrew():
    raw = raw_aggregates(tables(), 28)
    assert sorted(raw["id_student"]) == [1, 2]
    row2 = raw.set_index("id_student").loc[2]
    assert row2["dropout"] == 1 and math.isnan(row2["performance_risk"])
    assert raw.set_index("id_student").loc[1]["performance_risk"] == 0


def test_no_data_after_the_cutoff_or_before_the_observation_window_is_used():
    raw = raw_aggregates(tables(), 28).set_index("id_student")
    s1 = raw.loc[1]
    # Chỉ click ngày 2 và 15 (bỏ ngày -20 trước khi học phần bắt đầu và ngày 60 sau mốc)
    assert s1["events_total"] == 30 and s1["active_days"] == 2
    assert s1["days_enrolled"] == 28 and s1["days_since_last_activity"] == 13
    assert s1["types_used"] == 2 and s1["types_available"] == 4
    # Chỉ bài 10 tới hạn trước mốc; bài 11 (hạn 50) và Exam chưa tính
    assert s1["due_count"] == 1 and s1["submitted_count"] == 1 and s1["on_time_count"] == 1
    assert s1["score_mean"] == 80 and math.isnan(s1["score_first"])  # chỉ 1 điểm -> chưa có xu hướng
    s2 = raw.loc[2]
    assert s2["due_count"] == 1 and s2["submitted_count"] == 1 and s2["on_time_count"] == 0  # nộp ngày 25 > hạn 20
    assert s2["registration_lead_days"] == 5


def test_later_cutoff_sees_more_history():
    raw = raw_aggregates(tables(), 56).set_index("id_student")
    assert raw.loc[1]["due_count"] == 2 and raw.loc[1]["score_first"] == 80 and raw.loc[1]["score_last"] == 90


def test_derived_features_and_class_percentiles():
    raw = raw_aggregates(tables(), 28)
    features = derive_features(raw[RAW_COLUMNS]).set_axis(raw["id_student"])
    assert list(features.columns) == FEATURE_COLUMNS
    assert features.loc[1, "active_days_ratio"] == 2 / 28
    assert features.loc[2, "late_rate"] == 1.0
    assert features.loc[1, "submission_rate"] == 1.0
    # Sinh viên 1 hoạt động nhiều hơn và gần đây hơn sinh viên 2 trong cùng lớp
    assert features.loc[1, "pct_events"] > features.loc[2, "pct_events"]
    assert features.loc[1, "pct_recency"] > features.loc[2, "pct_recency"]


def test_missing_assessments_stay_missing_for_the_model():
    raw = pd.DataFrame([{
        "group": "g", "cutoff": 28, "events_total": 0, "active_days": 0, "days_enrolled": 10, "events_last14": 0, "events_prev14": 0,
        "days_since_last_activity": np.nan, "due_count": 0, "submitted_count": 0, "on_time_count": 0,
        "score_mean": np.nan, "score_first": np.nan, "score_last": np.nan, "registration_lead_days": 0, "types_used": 0, "types_available": 5,
    }])
    f = derive_features(raw).iloc[0]
    assert math.isnan(f["submission_rate"]) and math.isnan(f["avg_score"])
    assert f["has_due_assessments"] == 0 and f["has_scores"] == 0
    assert f["days_since_last_activity"] == 10  # chưa từng học: vắng suốt thời gian đã ghi danh
