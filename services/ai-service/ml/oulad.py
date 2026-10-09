"""Dựng bảng raw aggregates từ OULAD tại các mốc dự đoán sớm (ngày thứ C của học phần).

Nguyên tắc chống rò rỉ dữ liệu tương lai (leakage): tại mốc C chỉ dùng dữ liệu có ngày < C
(click, bài nộp, điểm). Sinh viên đã rút khỏi học phần trước mốc C bị loại khỏi mẫu của mốc đó
(họ đã bỏ học rồi, không còn gì để dự đoán).

Nhãn:
- dropout = final_result == "Withdrawn"
- performance_risk = 1 nếu "Fail", 0 nếu "Pass"/"Distinction"; NaN với Withdrawn (bài toán riêng)
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd

from .features import CUTOFF, GROUP, RAW_COLUMNS

KEY = ["code_module", "code_presentation", "id_student"]
MODULE_KEY = ["code_module", "code_presentation"]


@dataclass
class OuladTables:
    courses: pd.DataFrame
    assessments: pd.DataFrame
    vle: pd.DataFrame
    info: pd.DataFrame
    registration: pd.DataFrame
    student_assessment: pd.DataFrame
    daily: pd.DataFrame  # click theo (sinh viên, ngày)
    daily_types: pd.DataFrame  # (sinh viên, ngày, activity_type) có click


def load(raw_dir: Path) -> OuladTables:
    cat = "category"
    na = ["?"]  # OULAD dùng "?" cho giá trị thiếu
    courses = pd.read_csv(raw_dir / "courses.csv", na_values=na)
    assessments = pd.read_csv(raw_dir / "assessments.csv", na_values=na)
    vle = pd.read_csv(raw_dir / "vle.csv", usecols=["id_site", "code_module", "code_presentation", "activity_type"], na_values=na)
    info = pd.read_csv(raw_dir / "studentInfo.csv", usecols=KEY + ["final_result"], na_values=na)
    registration = pd.read_csv(raw_dir / "studentRegistration.csv", na_values=na)
    student_assessment = pd.read_csv(raw_dir / "studentAssessment.csv", na_values=na)
    student_vle = pd.read_csv(
        raw_dir / "studentVle.csv",
        dtype={"code_module": cat, "code_presentation": cat, "id_student": "int32", "id_site": "int32", "date": "int16", "sum_click": "int32"},
    )
    daily = student_vle.groupby(KEY + ["date"], observed=True, as_index=False)["sum_click"].sum()
    with_type = student_vle.merge(vle[["id_site", "activity_type"]], on="id_site", how="left")
    daily_types = with_type[KEY + ["date", "activity_type"]].drop_duplicates()
    for frame in (daily, daily_types):
        frame["code_module"] = frame["code_module"].astype(str)
        frame["code_presentation"] = frame["code_presentation"].astype(str)
    return OuladTables(courses, assessments, vle, info, registration, student_assessment, daily, daily_types)


def population(tables: OuladTables, cutoff: int) -> pd.DataFrame:
    """Sinh viên đã ghi danh trước mốc và chưa rút trước mốc, kèm nhãn."""
    reg = tables.registration.copy()
    reg["date_registration"] = reg["date_registration"].fillna(0)
    active = reg[(reg["date_registration"] < cutoff) & (reg["date_unregistration"].isna() | (reg["date_unregistration"] >= cutoff))]
    df = active.merge(tables.info, on=KEY, how="inner")
    df["dropout"] = (df["final_result"] == "Withdrawn").astype(int)
    df["performance_risk"] = np.where(df["final_result"] == "Withdrawn", np.nan, (df["final_result"] == "Fail").astype(float))
    return df


def raw_aggregates(tables: OuladTables, cutoff: int) -> pd.DataFrame:
    pop = population(tables, cutoff)
    base = pop[KEY + ["date_registration", "final_result", "dropout", "performance_risk"]].copy()
    base[GROUP] = base["code_module"] + "_" + base["code_presentation"]
    base[CUTOFF] = cutoff
    # Cửa sổ quan sát bắt đầu từ max(ngày ghi danh, ngày bắt đầu học phần) — giống LMS:
    # max(enrolled_at, start_date). Ghi danh sớm vài tháng không làm loãng tỷ lệ ngày có học.
    base["window_start"] = base["date_registration"].clip(lower=0)
    base["days_enrolled"] = (cutoff - base["window_start"]).clip(lower=1)
    base["registration_lead_days"] = -base["date_registration"]

    # --- Hoạt động VLE trong cửa sổ [window_start, cutoff) ---
    daily = tables.daily[tables.daily["date"] < cutoff].merge(base[KEY + ["window_start"]], on=KEY, how="inner")
    daily = daily[daily["date"] >= daily["window_start"]]
    vle = daily.groupby(KEY, as_index=False).agg(events_total=("sum_click", "sum"), active_days=("date", "nunique"), last_day=("date", "max"))
    last14 = daily[daily["date"] >= cutoff - 14].groupby(KEY, as_index=False)["sum_click"].sum().rename(columns={"sum_click": "events_last14"})
    prev14 = daily[(daily["date"] >= cutoff - 28) & (daily["date"] < cutoff - 14)].groupby(KEY, as_index=False)["sum_click"].sum().rename(columns={"sum_click": "events_prev14"})
    typed = tables.daily_types[tables.daily_types["date"] < cutoff].merge(base[KEY + ["window_start"]], on=KEY, how="inner")
    types = typed[typed["date"] >= typed["window_start"]].groupby(KEY, as_index=False)["activity_type"].nunique().rename(columns={"activity_type": "types_used"})
    available = tables.vle.groupby(MODULE_KEY, as_index=False)["activity_type"].nunique().rename(columns={"activity_type": "types_available"})

    df = base.merge(vle, on=KEY, how="left").merge(last14, on=KEY, how="left").merge(prev14, on=KEY, how="left").merge(types, on=KEY, how="left").merge(available, on=MODULE_KEY, how="left")
    for col in ("events_total", "active_days", "events_last14", "events_prev14", "types_used"):
        df[col] = df[col].fillna(0)
    df["days_since_last_activity"] = cutoff - df["last_day"]

    # --- Bài đánh giá (không tính Exam cuối kỳ) có hạn trước mốc và sau khi ghi danh ---
    due = tables.assessments[(tables.assessments["assessment_type"] != "Exam") & tables.assessments["date"].notna() & (tables.assessments["date"] < cutoff)]
    per_student_due = base[KEY + ["date_registration"]].merge(due[MODULE_KEY + ["id_assessment", "date"]], on=MODULE_KEY, how="inner")
    per_student_due = per_student_due[per_student_due["date"] >= per_student_due["date_registration"]]
    submissions = tables.student_assessment[(tables.student_assessment["date_submitted"] < cutoff) | (tables.student_assessment["is_banked"] == 1)]
    due_status = per_student_due.merge(submissions[["id_assessment", "id_student", "date_submitted"]], on=["id_assessment", "id_student"], how="left")
    due_status["submitted"] = due_status["date_submitted"].notna()
    due_status["on_time"] = due_status["submitted"] & (due_status["date_submitted"] <= due_status["date"])
    due_agg = due_status.groupby(KEY, as_index=False).agg(due_count=("id_assessment", "count"), submitted_count=("submitted", "sum"), on_time_count=("on_time", "sum"))

    # --- Điểm đã có trước mốc (mọi bài trừ Exam) ---
    module_assessments = tables.assessments[tables.assessments["assessment_type"] != "Exam"][MODULE_KEY + ["id_assessment"]]
    scored = tables.student_assessment[(tables.student_assessment["date_submitted"] < cutoff) & tables.student_assessment["score"].notna()].merge(module_assessments, on="id_assessment", how="inner")
    scored = scored.sort_values("date_submitted")
    score_agg = scored.groupby(KEY, as_index=False).agg(score_mean=("score", "mean"), score_first=("score", "first"), score_last=("score", "last"), score_count=("score", "count"))
    score_agg.loc[score_agg["score_count"] < 2, ["score_first", "score_last"]] = np.nan

    df = df.merge(due_agg, on=KEY, how="left").merge(score_agg.drop(columns="score_count"), on=KEY, how="left")
    for col in ("due_count", "submitted_count", "on_time_count"):
        df[col] = df[col].fillna(0)
    return df[KEY + ["final_result", "dropout", "performance_risk"] + RAW_COLUMNS]
