"""Dựng bảng "raw aggregates" của một khóa LMS theo đúng định nghĩa đã dùng cho OULAD (ml/oulad.py),
để `ml.features.derive_features` tính ra cùng bộ feature lúc huấn luyện.

Quy ước thời gian (giờ Việt Nam): mốc dự đoán = đầu ngày mai, cửa sổ = [max(ngày ghi danh, ngày bắt đầu khóa), mốc).
Như OULAD, hoạt động của hôm nay cho "số ngày chưa học" = 1, và 14 ngày gần nhất gồm cả hôm nay.

Ánh xạ OULAD -> LMS:
- events (click VLE)          -> events trong Learning_Daily_Stats (đã gộp mọi sự kiện học tập)
- bài đánh giá (trừ Exam)     -> bài tập + quiz đã công bố có hạn nộp, tới hạn sau khi ghi danh
- điểm 0-100                  -> Grades (score / max_score * 100), trừ bài luyện tập
- loại tài nguyên VLE         -> 6 loại: bài học, video, tài liệu, quiz, bài tập, hoạt động nhóm
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

import numpy as np
import pandas as pd
from sqlalchemy import text

from ml.features import CUTOFF, GROUP, RAW_COLUMNS

from ..db import connect

VN_TZ = timezone(timedelta(hours=7))
RESOURCE_TYPES = ("lesson", "video", "material", "quiz", "assignment", "collab")


@dataclass(frozen=True)
class CourseContext:
    id: str
    title: str
    instructor_id: str
    start_date: date | None
    end_date: date | None
    total_lessons: int
    available_types: int


def local_date(value: datetime | None) -> date | None:
    if value is None:
        return None
    if value.tzinfo is None:  # Prisma lưu UTC không kèm múi giờ
        value = value.replace(tzinfo=timezone.utc)
    return value.astimezone(VN_TZ).date()


def today_vn(now: datetime | None = None) -> date:
    return (now or datetime.now(timezone.utc)).astimezone(VN_TZ).date()


async def course_context(conn, course_id: str) -> CourseContext | None:
    row = (await conn.execute(
        text(
            """
            SELECT c.id, c.title, c.instructor_id, c.start_date, c.end_date,
                   (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS lessons,
                   (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id AND COALESCE(TRIM(l.video_url), '') <> '') AS video_lessons,
                   (SELECT COUNT(*) FROM course_materials m LEFT JOIN lessons l ON l.id = m.lesson_id
                     WHERE COALESCE(m.course_id, l.course_id) = c.id) AS materials,
                   (SELECT COUNT(*) FROM quizzes q LEFT JOIN lessons l ON l.id = q.lesson_id
                     WHERE COALESCE(q.course_id, l.course_id) = c.id AND q.status::text = 'PUBLISHED') AS quizzes,
                   (SELECT COUNT(*) FROM assignments a WHERE a.course_id = c.id) AS assignments,
                   (SELECT COUNT(*) FROM workspaces w WHERE w.course_id = c.id) AS workspaces
            FROM courses c
            -- Chỉ khóa đang mở: khóa đã lưu trữ / đã xóa không còn lớp đang học, không chấm nguy cơ hay cảnh báo.
            WHERE c.id = :id AND c.status::text = 'PUBLISHED' AND c.deleted_at IS NULL
            """
        ),
        {"id": course_id},
    )).mappings().first()
    if not row:
        return None
    available = sum(1 for key in ("lessons", "video_lessons", "materials", "quizzes", "assignments", "workspaces") if row[key])
    return CourseContext(
        id=row["id"], title=row["title"], instructor_id=row["instructor_id"],
        start_date=local_date(row["start_date"]), end_date=local_date(row["end_date"]),
        total_lessons=int(row["lessons"]), available_types=max(1, available),
    )


async def load_course_tables(course_id: str) -> dict[str, pd.DataFrame]:
    async with connect() as conn:
        students = (await conn.execute(
            text(
                """
                SELECT e.user_id, e.enrolled_at, e.progress_percentage, u.full_name
                FROM enrollments e JOIN users u ON u.id = e.user_id
                WHERE e.course_id = :c AND e.status::text <> 'DROPPED' AND u.role::text = 'STUDENT'
                """
            ),
            {"c": course_id},
        )).mappings().all()
        daily = (await conn.execute(
            text(
                """
                SELECT user_id, date, events, active_minutes, video_seconds, lesson_views, lessons_completed,
                       materials_opened, quiz_starts, quiz_submits, assignment_submits, collab_actions
                FROM learning_daily_stats WHERE course_id = :c
                """
            ),
            {"c": course_id},
        )).mappings().all()
        due = (await conn.execute(
            text(
                """
                SELECT 'A:' || a.id AS item_id, a.due_date, s.user_id, COALESCE(s.first_submitted_at, s.submitted_at) AS submitted_at
                FROM assignments a LEFT JOIN assignment_submissions s ON s.assignment_id = a.id
                WHERE a.course_id = :c AND a.due_date <= now()
                UNION ALL
                SELECT 'Q:' || q.id, q.due_date, t.user_id, MIN(t.submitted_at)
                FROM quizzes q LEFT JOIN lessons l ON l.id = q.lesson_id
                LEFT JOIN quiz_attempts t ON t.quiz_id = q.id AND t.submitted_at IS NOT NULL
                WHERE COALESCE(q.course_id, l.course_id) = :c AND q.status::text = 'PUBLISHED' AND q.due_date IS NOT NULL AND q.due_date <= now()
                GROUP BY q.id, q.due_date, t.user_id
                """
            ),
            {"c": course_id},
        )).mappings().all()
        grades = (await conn.execute(
            text(
                """
                SELECT g.user_id, g.score * 100.0 / NULLIF(a.max_score, 0) AS score, g.graded_at
                FROM grades g JOIN assessments a ON a.id = g.assessment_id
                WHERE a.course_id = :c AND a.type::text <> 'PRACTICE' AND a.max_score > 0
                """
            ),
            {"c": course_id},
        )).mappings().all()
    return {
        "students": pd.DataFrame(students, columns=["user_id", "enrolled_at", "progress_percentage", "full_name"]),
        "daily": pd.DataFrame(daily, columns=["user_id", "date", "events", "active_minutes", "video_seconds", "lesson_views", "lessons_completed",
                                              "materials_opened", "quiz_starts", "quiz_submits", "assignment_submits", "collab_actions"]),
        "due": pd.DataFrame(due, columns=["item_id", "due_date", "user_id", "submitted_at"]),
        "grades": pd.DataFrame(grades, columns=["user_id", "score", "graded_at"]),
    }


def build_raw(course: CourseContext, tables: dict[str, pd.DataFrame], today: date) -> pd.DataFrame:
    """Hàm thuần: bảng RAW_COLUMNS (+ user_id, full_name, progress, lessons_completed_14d) cho mọi SV của khóa."""
    students = tables["students"].copy()
    if students.empty:
        return pd.DataFrame(columns=["user_id", "full_name", *RAW_COLUMNS])
    cutoff = today + timedelta(days=1)
    students["enrolled_date"] = students["enrolled_at"].map(local_date)
    students["window_start"] = students["enrolled_date"].map(lambda d: max(d, course.start_date) if course.start_date else d)
    students["days_enrolled"] = students["window_start"].map(lambda d: max(1, (cutoff - d).days))
    students["registration_lead_days"] = students["enrolled_date"].map(lambda d: (course.start_date - d).days if course.start_date else np.nan)

    daily = tables["daily"].copy()
    if not daily.empty:
        daily["date"] = pd.to_datetime(daily["date"]).dt.date
        daily = daily.merge(students[["user_id", "window_start"]], on="user_id", how="inner")
        daily = daily[(daily["date"] >= daily["window_start"]) & (daily["date"] < cutoff)]
        daily["active"] = (daily["events"] > 0) | (daily["active_minutes"] > 0) | (daily["video_seconds"] > 0)

    rows = []
    for student in students.itertuples(index=False):
        mine = daily[daily["user_id"] == student.user_id] if not daily.empty else daily
        active = mine[mine["active"]] if not mine.empty else mine
        last14 = mine[mine["date"] >= cutoff - timedelta(days=14)] if not mine.empty else mine
        prev14 = mine[(mine["date"] >= cutoff - timedelta(days=28)) & (mine["date"] < cutoff - timedelta(days=14))] if not mine.empty else mine
        used = 0
        if not mine.empty:
            totals = mine[["lesson_views", "video_seconds", "materials_opened", "quiz_starts", "quiz_submits", "assignment_submits", "collab_actions"]].sum()
            used = sum(int(v > 0) for v in (totals.lesson_views, totals.video_seconds, totals.materials_opened,
                                              totals.quiz_starts + totals.quiz_submits, totals.assignment_submits, totals.collab_actions))
        rows.append({
            "user_id": student.user_id,
            "full_name": student.full_name,
            "progress_percentage": float(student.progress_percentage or 0),
            "lessons_completed_14d": int(last14["lessons_completed"].sum()) if not last14.empty else 0,
            GROUP: course.id,
            CUTOFF: int(student.days_enrolled),
            "events_total": float(mine["events"].sum()) if not mine.empty else 0.0,
            "active_days": float(len(active)),
            "days_enrolled": float(student.days_enrolled),
            "events_last14": float(last14["events"].sum()) if not last14.empty else 0.0,
            "events_prev14": float(prev14["events"].sum()) if not prev14.empty else 0.0,
            "days_since_last_activity": float((cutoff - active["date"].max()).days) if not active.empty else np.nan,
            "registration_lead_days": student.registration_lead_days,
            "types_used": float(used),
            "types_available": float(course.available_types),
            **_assessment_raw(student.user_id, student.enrolled_at, tables),
        })
    return pd.DataFrame(rows)


def _assessment_raw(user_id: str, enrolled_at: datetime, tables: dict[str, pd.DataFrame]) -> dict:
    due = tables["due"]
    due_count = submitted = on_time = 0
    if not due.empty:
        items = due[due["due_date"] >= enrolled_at]
        mine = items[items["user_id"] == user_id].drop_duplicates("item_id")
        due_count = int(items["item_id"].nunique())
        submitted = int(mine["submitted_at"].notna().sum())
        on_time = int((mine["submitted_at"].notna() & (mine["submitted_at"] <= mine["due_date"])).sum())
    scores = tables["grades"]
    scores = scores[(scores["user_id"] == user_id) & scores["score"].notna()].sort_values("graded_at") if not scores.empty else scores
    count = len(scores)
    return {
        "due_count": float(due_count),
        "submitted_count": float(submitted),
        "on_time_count": float(on_time),
        "score_mean": float(scores["score"].mean()) if count else np.nan,
        "score_first": float(scores["score"].iloc[0]) if count >= 2 else np.nan,
        "score_last": float(scores["score"].iloc[-1]) if count >= 2 else np.nan,
    }
