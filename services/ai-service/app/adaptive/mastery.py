"""Mức thành thạo của sinh viên theo chủ đề (Adaptive Learning, tuần 12).

Bằng chứng = mỗi câu trả lời ĐÃ CHẤM XONG (câu tự luận chờ chấm chưa tính) của quiz mà sinh viên đã được
xem điểm (cùng quy tắc result_visibility của lms-api, để gợi ý không làm lộ điểm chưa công bố):
    tỷ lệ đúng r = final_score / points  (0–1, câu chấm một phần được tính một phần)
    trọng số w = 0.5 ^ (số ngày đã qua / 14)       (bán rã 14 ngày: kết quả gần đây quan trọng hơn)
    bài luyện tập cá nhân tính thêm hệ số 0.5     (không có giám sát như bài kiểm tra)

    mastery = (Σ w·r + 1) / (Σ w + 2)              (làm mượt Bayes: chưa có bằng chứng = 0.5,
                                                    làm 1 câu không nhảy ngay lên 0% hay 100%)

Đơn vị kiến thức: chủ đề của câu hỏi (Course_Question_Topics). Câu chưa gắn chủ đề thì dùng bài học
của quiz (Quizzes.lesson_id) làm đơn vị dự phòng.
"""

from __future__ import annotations

import json
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import text

from ..db import connect, transaction

HALF_LIFE_DAYS = 14.0
PRACTICE_WEIGHT = 0.5
UNKNOWN_MASTERY = 0.5


@dataclass(frozen=True)
class Evidence:
    unit_key: str
    topic_id: str | None
    lesson_id: str | None
    ratio: float
    at: datetime
    weight: float = 1.0


@dataclass
class UnitMastery:
    unit_key: str
    topic_id: str | None
    lesson_id: str | None
    mastery: float
    correct_weight: float
    total_weight: float
    evidence_count: int
    last_evidence_at: datetime | None


def unit_key_for(topic_id: str | None, lesson_id: str | None) -> str | None:
    if topic_id:
        return f"topic:{topic_id}"
    if lesson_id:
        return f"lesson:{lesson_id}"
    return None


def decay(age_days: float) -> float:
    return 0.5 ** (max(0.0, age_days) / HALF_LIFE_DAYS)


def smoothed(correct: float, total: float) -> float:
    return (correct + 1) / (total + 2)


def aggregate(evidence: list[Evidence], now: datetime) -> dict[str, UnitMastery]:
    units: dict[str, UnitMastery] = {}
    for item in evidence:
        weight = item.weight * decay((now - item.at).total_seconds() / 86_400)
        unit = units.get(item.unit_key)
        if unit is None:
            unit = units[item.unit_key] = UnitMastery(item.unit_key, item.topic_id, item.lesson_id, UNKNOWN_MASTERY, 0.0, 0.0, 0, None)
        unit.correct_weight += weight * max(0.0, min(1.0, item.ratio))
        unit.total_weight += weight
        unit.evidence_count += 1
        unit.last_evidence_at = item.at if unit.last_evidence_at is None else max(unit.last_evidence_at, item.at)
    for unit in units.values():
        unit.mastery = round(smoothed(unit.correct_weight, unit.total_weight), 4)
        unit.correct_weight = round(unit.correct_weight, 4)
        unit.total_weight = round(unit.total_weight, 4)
    return units


def _aware(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


def practice_evidence(questions: list[dict], answers: dict, at: datetime) -> list[Evidence]:
    """Bằng chứng từ một bài luyện tập đã nộp (questions/answers là JSON của Practice_Sessions)."""
    result = []
    for question in questions:
        answer = answers.get(question.get("id")) or {}
        key = unit_key_for(question.get("topic_id"), question.get("lesson_id"))
        if key is None or "correct" not in answer:
            continue
        result.append(Evidence(key, question.get("topic_id"), question.get("lesson_id"), 1.0 if answer["correct"] else 0.0, at, PRACTICE_WEIGHT))
    return result


async def load_evidence(user_id: str, course_id: str) -> list[Evidence]:
    async with connect() as conn:
        rows = (await conn.execute(
            text(
                """
                SELECT q.topic_id, z.lesson_id, ans.final_score / q.points AS ratio,
                       COALESCE(t.submitted_at, t.finished_at, t.started_at) AS at
                FROM quiz_attempt_answers ans
                JOIN quiz_attempts t ON t.id = ans.attempt_id
                JOIN questions q ON q.id = ans.question_id
                JOIN quizzes z ON z.id = q.quiz_id
                LEFT JOIN lessons l ON l.id = z.lesson_id
                WHERE t.user_id = :u AND COALESCE(z.course_id, l.course_id) = :c
                  AND t.status::text = 'COMPLETED' AND ans.final_score IS NOT NULL AND q.points > 0
                  AND (z.result_visibility IN ('FULL_REVIEW', 'SCORE_ONLY')
                       OR (z.result_visibility = 'AFTER_DUE_DATE' AND z.due_date <= (now() AT TIME ZONE 'UTC'))
                       OR (z.result_visibility = 'HIDDEN' AND z.grades_released_at IS NOT NULL))
                """
            ),
            {"u": user_id, "c": course_id},
        )).mappings().all()
        sessions = (await conn.execute(
            text(
                """
                SELECT questions, answers, completed_at FROM practice_sessions
                WHERE user_id = :u AND course_id = :c AND status = 'COMPLETED' AND answers IS NOT NULL
                """
            ),
            {"u": user_id, "c": course_id},
        )).mappings().all()
    evidence = []
    for row in rows:
        key = unit_key_for(row["topic_id"], row["lesson_id"])
        if key and row["at"] is not None:
            evidence.append(Evidence(key, row["topic_id"], None if row["topic_id"] else row["lesson_id"], float(row["ratio"]), _aware(row["at"])))
    for session in sessions:
        questions = session["questions"] if isinstance(session["questions"], list) else json.loads(session["questions"] or "[]")
        answers = session["answers"] if isinstance(session["answers"], dict) else json.loads(session["answers"] or "{}")
        evidence.extend(practice_evidence(questions, answers, _aware(session["completed_at"])))
    return evidence


async def recompute_mastery(user_id: str, course_id: str, now: datetime | None = None) -> dict[str, UnitMastery]:
    now = now or datetime.now(timezone.utc)
    units = aggregate(await load_evidence(user_id, course_id), now)
    stamp = now.replace(tzinfo=None)
    async with transaction() as conn:
        for unit in units.values():
            await conn.execute(
                text(
                    """
                    INSERT INTO student_topic_mastery (id, user_id, course_id, unit_key, topic_id, lesson_id, mastery, correct_weight,
                        total_weight, evidence_count, last_evidence_at, updated_at)
                    VALUES (:id, :u, :c, :key, :topic, :lesson, :mastery, :correct, :total, :count, :last, :now)
                    ON CONFLICT (user_id, course_id, unit_key) DO UPDATE SET
                        mastery = EXCLUDED.mastery, correct_weight = EXCLUDED.correct_weight, total_weight = EXCLUDED.total_weight,
                        evidence_count = EXCLUDED.evidence_count, last_evidence_at = EXCLUDED.last_evidence_at, updated_at = EXCLUDED.updated_at
                    """
                ),
                {
                    "id": str(uuid.uuid4()), "u": user_id, "c": course_id, "key": unit.unit_key, "topic": unit.topic_id, "lesson": unit.lesson_id,
                    "mastery": unit.mastery, "correct": unit.correct_weight, "total": unit.total_weight, "count": unit.evidence_count,
                    "last": unit.last_evidence_at.astimezone(timezone.utc).replace(tzinfo=None) if unit.last_evidence_at else None, "now": stamp,
                },
            )
        await conn.execute(
            text("DELETE FROM student_topic_mastery WHERE user_id = :u AND course_id = :c AND NOT (unit_key = ANY(:keys))"),
            {"u": user_id, "c": course_id, "keys": list(units)},
        )
    return units


async def mastery_view(user_id: str, course_id: str) -> list[dict]:
    """Mức thành thạo kèm tên chủ đề / bài và các bài học gắn với chủ đề (cho giao diện và gợi ý)."""
    async with connect() as conn:
        rows = (await conn.execute(
            text(
                """
                SELECT m.unit_key, m.topic_id, m.lesson_id, m.mastery, m.correct_weight, m.total_weight, m.evidence_count, m.last_evidence_at,
                       COALESCE(t.name, l.title) AS name,
                       COALESCE(
                         (SELECT json_agg(json_build_object('id', ll.id, 'title', ll.title, 'order_index', ll.order_index) ORDER BY ll.order_index)
                          FROM lesson_topics lt JOIN lessons ll ON ll.id = lt.lesson_id WHERE lt.topic_id = m.topic_id),
                         CASE WHEN m.lesson_id IS NOT NULL THEN json_build_array(json_build_object('id', l.id, 'title', l.title, 'order_index', l.order_index)) END
                       ) AS lessons
                FROM student_topic_mastery m
                LEFT JOIN course_question_topics t ON t.id = m.topic_id
                LEFT JOIN lessons l ON l.id = m.lesson_id
                WHERE m.user_id = :u AND m.course_id = :c
                ORDER BY m.mastery
                """
            ),
            {"u": user_id, "c": course_id},
        )).mappings().all()
    return [{**row, "lessons": row["lessons"] or []} for row in rows]
