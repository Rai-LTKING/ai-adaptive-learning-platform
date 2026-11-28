"""Quy tắc nghiệp vụ của cảnh báo nguy cơ (hàm thuần, có test).

- Chưa đủ dữ liệu: SV học dưới 7 ngày hoặc khóa mới chạy dưới 7 ngày -> không đưa ra mức nguy cơ.
- Mức: HIGH nếu một trong hai xác suất (bỏ học / trượt) vượt ngưỡng high, MEDIUM nếu vượt ngưỡng medium.
- Chống đổi mức liên tục: tăng mức cập nhật ngay; giảm mức chỉ khi xác suất thấp hơn ngưỡng - 0.05
  trong 2 lần tính liên tiếp.
- Cảnh báo giảng viên chỉ khi mức tăng; cùng một SV 7 ngày mới báo lại, trừ khi mức tiếp tục tăng.
- Lý do: tối đa 3 câu tiếng Việt từ các chỉ số lệch nhiều nhất so với lớp (không đưa xác suất thô).
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import date, datetime, timedelta

LEVEL_RANK = {None: -1, "LOW": 0, "MEDIUM": 1, "HIGH": 2}
MIN_DAYS = 7
HYSTERESIS_MARGIN = 0.05
DOWNGRADE_RUNS = 2
ALERT_COOLDOWN = timedelta(days=7)
MAX_REASONS = 3


def rank(level: str | None) -> int:
    return LEVEL_RANK.get(level, -1)


def nearest_cutoff(days_enrolled: float, cutoffs: list[int]) -> int | None:
    """Mô hình của mốc gần nhất với số ngày đã học (hòa thì lấy mốc sớm hơn); dưới 7 ngày -> None."""
    if days_enrolled < MIN_DAYS or not cutoffs:
        return None
    return min(sorted(cutoffs), key=lambda cutoff: abs(cutoff - days_enrolled))


@dataclass(frozen=True)
class Thresholds:
    medium: float
    high: float


def level_for(dropout: float, performance: float | None, dropout_t: Thresholds, performance_t: Thresholds, margin: float = 0.0) -> str:
    """Mức nguy cơ; `margin` > 0 hạ ngưỡng xuống (dùng để biết xác suất còn sát ngưỡng cũ hay không)."""
    def reaches(attr: str) -> bool:
        if dropout >= getattr(dropout_t, attr) - margin:
            return True
        return performance is not None and performance >= getattr(performance_t, attr) - margin

    if reaches("high"):
        return "HIGH"
    if reaches("medium"):
        return "MEDIUM"
    return "LOW"


def apply_hysteresis(previous: str | None, raw: str, sticky: str, below_count: int) -> tuple[str, int]:
    """raw = mức theo ngưỡng; sticky = mức khi hạ ngưỡng 0.05. Trả về (mức hiển thị, số lần liên tiếp dưới ngưỡng)."""
    if previous is None or rank(raw) >= rank(previous):
        return raw, 0
    if rank(sticky) >= rank(previous):  # còn sát ngưỡng cũ: giữ mức, đếm lại từ đầu
        return previous, 0
    count = below_count + 1
    if count >= DOWNGRADE_RUNS:
        return raw, 0
    return previous, count


def should_alert(previous: str | None, new: str, alerted_level: str | None, alerted_at: datetime | None, now: datetime) -> bool:
    if new not in ("MEDIUM", "HIGH") or rank(new) <= max(rank(previous), rank("LOW")):
        return False
    if alerted_at is None or alerted_level is None or rank(new) > rank(alerted_level):
        return True
    return now - alerted_at >= ALERT_COOLDOWN


def projected_completion(progress: float, lessons_completed_14d: int, total_lessons: int, today: date, end_date: date | None) -> float | None:
    """Tốc độ học 14 ngày gần nhất kéo dài tới ngày kết thúc khóa -> % hoàn thành dự kiến."""
    if end_date is None or total_lessons <= 0:
        return None
    if today >= end_date:
        return round(min(100.0, progress), 1)
    per_day = lessons_completed_14d / 14 / total_lessons * 100
    return round(min(100.0, progress + per_day * (end_date - today).days), 1)


def _missing(value) -> bool:
    return value is None or (isinstance(value, float) and math.isnan(value))


def _fmt(value: float) -> str:
    return f"{value:.1f}".replace(".", ",")


def reasons(raw: dict, features: dict, class_size: int) -> list[dict]:
    """Tối đa 3 lý do dễ hiểu, xếp theo mức nghiêm trọng. `raw` / `features` là một dòng của bảng raw / feature."""
    found: list[dict] = []

    def add(code: str, feature: str, text: str, severity: float) -> None:
        found.append({"code": code, "feature": feature, "text": text, "severity": round(min(1.0, max(0.0, severity)), 3)})

    comparable = class_size >= 3
    days_enrolled = int(raw["days_enrolled"])
    since = raw["days_since_last_activity"]
    if _missing(since):
        add("NEVER_ACTIVE", "days_since_last_activity", f"Chưa vào học từ khi ghi danh ({days_enrolled} ngày)", 1.0)
    elif since - 1 >= 3:
        idle = int(since - 1)
        add("INACTIVE", "days_since_last_activity", f"{idle} ngày chưa vào học", 0.35 + idle / 14)

    due, submitted, on_time = int(raw["due_count"]), int(raw["submitted_count"]), int(raw["on_time_count"])
    if due and submitted < due:
        add("MISSING_WORK", "submission_rate", f"Chưa nộp {due - submitted}/{due} bài đã tới hạn", 0.5 + 0.5 * (due - submitted) / due)
    late = submitted - on_time
    if submitted and late > 0:
        add("LATE_WORK", "late_rate", f"Nộp trễ {late}/{submitted} bài", 0.3 + 0.5 * late / submitted)

    score, pct_score = raw["score_mean"], features.get("pct_avg_score")
    if not _missing(score):
        if comparable and not _missing(pct_score) and pct_score <= 0.3:
            add("LOW_SCORE", "avg_score", f"Điểm TB {_fmt(score / 10)}/10, thấp hơn {round((1 - pct_score) * 100)}% lớp", 0.4 + (1 - pct_score) * 0.5)
        elif score < 50:
            add("LOW_SCORE", "avg_score", f"Điểm TB {_fmt(score / 10)}/10", 0.6)
    trend = raw["score_last"] - raw["score_first"] if not (_missing(raw["score_last"]) or _missing(raw["score_first"])) else None
    if trend is not None and trend <= -15:
        add("SCORE_DROP", "score_trend", f"Điểm bài gần nhất giảm {_fmt(abs(trend) / 10)} so với bài đầu", 0.45)

    pct_days = features.get("pct_active_days")
    if comparable and not _missing(pct_days) and pct_days <= 0.3 and features.get("active_days_ratio", 1) < 0.5 and not _missing(since):
        add("IRREGULAR", "active_days_ratio", f"Học {int(raw['active_days'])}/{days_enrolled} ngày, ít hơn {round((1 - pct_days) * 100)}% lớp", 0.3 + (1 - pct_days) * 0.4)

    last14, prev14 = raw["events_last14"], raw["events_prev14"]
    if prev14 >= 5 and last14 < prev14:
        drop = 1 - (last14 + 1) / (prev14 + 1)
        if drop >= 0.5:
            add("ACTIVITY_DROP", "activity_trend", f"Hoạt động 2 tuần gần đây giảm {round(drop * 100)}%", 0.3 + drop * 0.5)

    pct_events = features.get("pct_events")
    if comparable and not _missing(pct_events) and pct_events <= 0.3 and not _missing(since):
        add("LOW_ACTIVITY", "pct_events", f"Mức hoạt động thấp hơn {round((1 - pct_events) * 100)}% lớp", 0.25 + (1 - pct_events) * 0.35)

    found.sort(key=lambda item: item["severity"], reverse=True)
    seen: set[str] = set()
    unique = [item for item in found if not (item["code"] in seen or seen.add(item["code"]))]
    return unique[:MAX_REASONS]


RULE_MODEL_VERSION = "rules-v1"


def rule_based_level(raw: dict) -> str:
    """Mức nguy cơ khi CHƯA đủ dữ liệu cho mô hình ML (SV/khóa dưới 7 ngày): chỉ dựa trên tín hiệu rõ ràng,
    để giảng viên không phải đợi 1 tuần mới thấy SV bỏ học hoặc bỏ bài.

    - HIGH: không vào học >= 7 ngày; chưa từng vào học sau >= 3 ngày ghi danh; hoặc nộp < 50% bài tới hạn (>= 2 bài).
    - MEDIUM: không vào học >= 4 ngày; còn bài tới hạn chưa nộp; hoặc điểm TB < 5/10.
    - Còn lại LOW.
    """
    days_enrolled = int(raw["days_enrolled"])
    since = raw["days_since_last_activity"]
    idle = None if _missing(since) else int(since - 1)
    due, submitted = int(raw["due_count"]), int(raw["submitted_count"])
    score = raw["score_mean"]

    if (idle is None and days_enrolled >= 3) or (idle is not None and idle >= 7) or (due >= 2 and submitted / due < 0.5):
        return "HIGH"
    if (idle is not None and idle >= 4) or (due and submitted < due) or (not _missing(score) and score < 50):
        return "MEDIUM"
    return "LOW"


def rule_floor(level: str, raw: dict) -> str:
    """Sàn theo luật cho mức của mô hình ML: tín hiệu HIGH rõ ràng (chưa từng vào học, nghỉ >= 7 ngày, nộp < 50% bài)
    không bị mô hình hạ xuống. Mô hình so SV với cả lớp, nên khi cả lớp cùng ít hoạt động thì không ai bị coi là kém."""
    return "HIGH" if rule_based_level(raw) == "HIGH" else level


_CLASS_COMPARISONS = {
    "pct_active_days": "Số ngày học",
    "pct_events": "Mức hoạt động",
    "pct_recency": "Mức hoạt động gần đây",
    "pct_avg_score": "Điểm trung bình",
}


def fallback_reason(features: dict, class_size: int) -> dict:
    """Mô hình gắn MEDIUM / HIGH nhưng không quy tắc nào khớp: nêu chỉ số thấp nhất so với lớp,
    để giảng viên không thấy một cảnh báo không có lý do."""
    candidates = {k: features.get(k) for k in _CLASS_COMPARISONS if not _missing(features.get(k))}
    if class_size >= 3 and candidates:
        feature, pct = min(candidates.items(), key=lambda item: item[1])
        if pct < 0.5:
            return {"code": "BELOW_CLASS", "feature": feature, "text": f"{_CLASS_COMPARISONS[feature]} thấp hơn {round((1 - pct) * 100)}% lớp", "severity": 0.2}
    return {"code": "COMBINED", "feature": None, "text": "Nhiều chỉ số cùng ở mức thấp, chưa có chỉ số nào nổi bật", "severity": 0.1}
