"""Bộ feature dùng chung cho OULAD (huấn luyện) và dữ liệu LMS (dự đoán thật).

Cả hai nguồn đều được quy về cùng một bảng "raw aggregates" cho mỗi sinh viên × khóa tại
một mốc thời gian, rồi `derive_features` tính feature theo cùng một công thức — tránh lệch
giữa lúc huấn luyện và lúc chạy thật (training/serving skew).

Thang đo hai nguồn khác nhau (OULAD đếm click, LMS đếm sự kiện), nên ngoài feature tuyệt đối
còn có feature phân vị trong cùng khóa/kỳ (pct_*): mô hình học "thấp hơn bạn cùng lớp" thay vì
"ít hơn 300 click".

KHÔNG dùng thông tin nhân khẩu học (giới tính, vùng miền, imd_band, tuổi, khuyết tật, học vấn):
(1) vấn đề đạo đức / công bằng, (2) LMS không thu thập các thông tin này.
"""

from __future__ import annotations

import numpy as np
import pandas as pd

GROUP = "group"
CUTOFF = "cutoff"

# Cột đầu vào (mỗi dòng = 1 sinh viên × 1 khóa tại 1 mốc).
RAW_COLUMNS = [
    GROUP,
    CUTOFF,
    "events_total",  # OULAD: tổng click; LMS: tổng sự kiện học tập
    "active_days",  # số ngày có hoạt động từ khi ghi danh tới mốc
    "days_enrolled",  # số ngày từ khi ghi danh tới mốc (>= 1)
    "events_last14",  # hoạt động 14 ngày gần nhất
    "events_prev14",  # hoạt động 14 ngày trước đó
    "days_since_last_activity",  # NaN nếu chưa từng hoạt động
    "due_count",  # bài đánh giá đã tới hạn (sau khi ghi danh)
    "submitted_count",  # đã nộp trong số bài tới hạn
    "on_time_count",  # nộp đúng hạn
    "score_mean",  # điểm TB thang 100 (NaN nếu chưa có điểm)
    "score_first",
    "score_last",
    "registration_lead_days",  # ghi danh trước ngày bắt đầu bao nhiêu ngày (âm = ghi danh muộn)
    "types_used",  # số loại tài nguyên đã dùng
    "types_available",  # số loại tài nguyên khóa có
]

FEATURE_COLUMNS = [
    "active_days_ratio",
    "events_per_active_day",
    "activity_trend",
    "days_since_last_activity",
    "submission_rate",
    "late_rate",
    "avg_score",
    "score_trend",
    "registration_lead_days",
    "resource_diversity",
    "has_due_assessments",
    "has_scores",
    "pct_events",
    "pct_active_days",
    "pct_recency",
    "pct_avg_score",
]


# Feature cho mô hình chạy thật trên LMS: bỏ `events_per_active_day` vì phụ thuộc thang đo
# (OULAD đếm click, LMS đếm sự kiện) — giữ lại sẽ gây lệch giữa lúc huấn luyện và lúc dự đoán.
# Mức hoạt động vẫn được thể hiện qua phân vị trong lớp (pct_events).
MODEL_FEATURES = [col for col in FEATURE_COLUMNS if col != "events_per_active_day"]


def _safe_div(numerator: pd.Series, denominator: pd.Series) -> pd.Series:
    return numerator / denominator.where(denominator > 0)


def derive_features(raw: pd.DataFrame) -> pd.DataFrame:
    """Tính FEATURE_COLUMNS từ RAW_COLUMNS. Giữ NaN ở các feature không xác định (chưa có bài tới hạn,
    chưa có điểm) để mô hình tự xử lý (HistGradientBoosting, XGBoost) hoặc impute (Logistic Regression, Random Forest)."""
    missing = [col for col in RAW_COLUMNS if col not in raw.columns]
    if missing:
        raise ValueError(f"Thiếu cột raw: {missing}")

    df = pd.DataFrame(index=raw.index)
    days_enrolled = raw["days_enrolled"].clip(lower=1)
    df["active_days_ratio"] = (raw["active_days"] / days_enrolled).clip(0, 1)
    df["events_per_active_day"] = _safe_div(raw["events_total"], raw["active_days"]).fillna(0)
    df["activity_trend"] = np.log1p(raw["events_last14"]) - np.log1p(raw["events_prev14"])
    # Chưa từng hoạt động: coi như vắng mặt suốt thời gian đã ghi danh.
    df["days_since_last_activity"] = raw["days_since_last_activity"].fillna(days_enrolled).clip(lower=0)
    df["submission_rate"] = _safe_div(raw["submitted_count"], raw["due_count"]).clip(0, 1)
    df["late_rate"] = _safe_div(raw["submitted_count"] - raw["on_time_count"], raw["submitted_count"]).clip(0, 1)
    df["avg_score"] = raw["score_mean"]
    df["score_trend"] = raw["score_last"] - raw["score_first"]
    df["registration_lead_days"] = raw["registration_lead_days"].clip(-60, 120)
    df["resource_diversity"] = _safe_div(raw["types_used"], raw["types_available"]).fillna(0).clip(0, 1)
    df["has_due_assessments"] = (raw["due_count"] > 0).astype(float)
    df["has_scores"] = raw["score_mean"].notna().astype(float)

    groups = raw[GROUP]
    df["pct_events"] = raw["events_total"].groupby(groups).rank(pct=True)
    df["pct_active_days"] = df["active_days_ratio"].groupby(groups).rank(pct=True)
    # Phân vị "mới hoạt động gần đây": cao = vừa học gần đây hơn bạn cùng lớp.
    df["pct_recency"] = df["days_since_last_activity"].groupby(groups).rank(ascending=False, pct=True)
    df["pct_avg_score"] = df["avg_score"].groupby(groups).rank(pct=True)
    return df[FEATURE_COLUMNS]


# Tên feature dễ hiểu (dùng cho giải thích lý do cảnh báo ở tuần 11).
FEATURE_LABELS_VI = {
    "active_days_ratio": "Tỷ lệ ngày có học",
    "events_per_active_day": "Mức hoạt động mỗi ngày học",
    "activity_trend": "Xu hướng hoạt động 2 tuần gần đây",
    "days_since_last_activity": "Số ngày chưa vào học",
    "submission_rate": "Tỷ lệ nộp bài",
    "late_rate": "Tỷ lệ nộp muộn",
    "avg_score": "Điểm trung bình",
    "score_trend": "Xu hướng điểm",
    "registration_lead_days": "Thời điểm ghi danh",
    "resource_diversity": "Mức đa dạng tài nguyên đã dùng",
    "has_due_assessments": "Đã có bài tới hạn",
    "has_scores": "Đã có điểm",
    "pct_events": "Mức hoạt động so với lớp",
    "pct_active_days": "Độ đều đặn so với lớp",
    "pct_recency": "Mức gần đây so với lớp",
    "pct_avg_score": "Điểm so với lớp",
}
