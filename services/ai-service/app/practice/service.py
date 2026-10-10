"""Bài luyện tập cá nhân (đi từ gợi ý PRACTICE): không vào sổ điểm, không tính tiến độ khóa.

Chọn câu: ưu tiên câu trong ngân hàng đề của khóa (giảng viên đã duyệt), bỏ câu đang nằm trong quiz còn mở để không
lộ đề; thiếu thì lấy từ kho câu AI soạn (PRACTICE_SET, dùng chung cả khóa). Ưu tiên câu sinh viên chưa gặp gần đây.
Kết quả luyện tập được tính vào mức thành thạo với trọng số 0.5.
"""

from __future__ import annotations

import json
import random
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import text

from ..db import connect, transaction
from ..generation import jobs
from .grading import GRADABLE_TYPES, correct_answer_text, grade_session

SESSION_SIZE = 5
RESUME_HOURS = 2
POOL_SIZE = 10


class PracticeError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _json(value: Any) -> Any:
    if isinstance(value, (dict, list)) or value is None:
        return value
    return json.loads(value)


def normalize_options(options: Any) -> list[dict[str, str]]:
    result = []
    for index, option in enumerate(_json(options) or []):
        if isinstance(option, str):
            result.append({"id": chr(65 + index), "text": option})
        elif isinstance(option, dict):
            result.append({"id": str(option.get("id") or chr(65 + index)), "text": str(option.get("text") or "")})
    return result


def well_formed(question: dict[str, Any]) -> bool:
    key = question.get("answer_key") or {}
    kind = question["type"]
    if kind == "SINGLE_CHOICE":
        return bool(key.get("optionId")) and len(question["options"]) >= 2
    if kind == "MULTIPLE_CHOICE":
        return bool(key.get("optionIds")) and len(question["options"]) >= 2
    if kind in ("TRUE_FALSE", "YES_NO"):
        return key.get("value") is not None
    if kind == "SHORT_ANSWER":
        return bool(key.get("acceptedAnswers"))
    if kind == "FILL_BLANK":
        return bool(key.get("blanks"))
    return False


def public_question(question: dict[str, Any]) -> dict[str, Any]:
    """Câu hỏi gửi cho sinh viên khi đang làm: không có đáp án / giải thích."""
    return {
        "id": question["id"],
        "origin": question["origin"],
        "type": question["type"],
        "content": question["content"],
        "options": [{"id": o["id"], "displayLetter": o["id"], "cleanedText": o["text"], "rawText": o["text"]} for o in question["options"]],
        "interactionConfig": question.get("interaction_config") or {},
    }


def result_question(question: dict[str, Any], graded: dict[str, Any] | None) -> dict[str, Any]:
    return {
        **public_question(question),
        "correct": bool(graded and graded.get("correct")),
        "answer": (graded or {}).get("answer"),
        "correct_answer": correct_answer_text(question),
        "explanation": question.get("explanation") or "",
        "source": question.get("source"),
    }


def session_view(row: dict[str, Any]) -> dict[str, Any]:
    questions = _json(row["questions"]) or []
    answers = _json(row["answers"]) or {}
    completed = row["status"] == "COMPLETED"
    return {
        "id": row["id"],
        "course_id": row["course_id"],
        "topic_id": row["topic_id"],
        "lesson_id": row["lesson_id"],
        "topic_name": row.get("topic_name"),
        "source": row["source"],
        "status": row["status"],
        "score": row["score"],
        "correct_count": row["correct_count"],
        "created_at": row["created_at"],
        "completed_at": row["completed_at"],
        "reported": [item["question_id"] for item in (_json(row.get("reports")) or [])],
        "questions": [result_question(q, answers.get(q["id"])) if completed else public_question(q) for q in questions],
    }


def pick(pool: list[dict[str, Any]], count: int, seen: set[str], rng: random.Random | None = None) -> list[dict[str, Any]]:
    """Lấy `count` câu, ưu tiên câu chưa gặp gần đây; trong mỗi nhóm chọn ngẫu nhiên."""
    rng = rng or random.Random()
    fresh = [q for q in pool if q["id"] not in seen]
    stale = [q for q in pool if q["id"] in seen]
    rng.shuffle(fresh)
    rng.shuffle(stale)
    return (fresh + stale)[:count]


async def topic_scope(course_id: str, topic_id: str | None, lesson_id: str | None) -> tuple[str | None, list[str]]:
    """Tên chủ đề và danh sách chủ đề dùng để lọc ngân hàng đề (bài học -> các chủ đề gắn với bài)."""
    async with connect() as conn:
        if topic_id:
            name = (await conn.execute(
                text("SELECT name FROM course_question_topics WHERE id = :id AND course_id = :c"), {"id": topic_id, "c": course_id},
            )).scalar()
            if not name:
                raise PracticeError(404, "Chủ đề không thuộc khóa học này.")
            return name, [topic_id]
        if lesson_id:
            lesson = (await conn.execute(text("SELECT title FROM lessons WHERE id = :id AND course_id = :c"), {"id": lesson_id, "c": course_id})).scalar()
            if not lesson:
                raise PracticeError(404, "Bài học không thuộc khóa học này.")
            topics = (await conn.execute(text("SELECT topic_id FROM lesson_topics WHERE lesson_id = :id"), {"id": lesson_id})).scalars().all()
            return lesson, list(topics)
    raise PracticeError(400, "Hãy chọn chủ đề hoặc bài học để luyện tập.")


async def bank_questions(course_id: str, topic_ids: list[str]) -> list[dict[str, Any]]:
    if not topic_ids:
        return []
    async with connect() as conn:
        rows = (await conn.execute(
            text(
                """
                SELECT r.id, CASE WHEN r.type::text = 'MCQ' THEN 'SINGLE_CHOICE' ELSE r.type::text END AS type, r.content, r.options,
                       r.interaction_config, r.answer_key, r.grading_config, r.explanation, r.topic_id
                FROM question_bank_revisions r JOIN question_bank_items i ON i.id = r.item_id AND r.version = i.current_version
                WHERE i.course_id = :c AND NOT i.is_archived AND r.topic_id = ANY(:topics)
                  AND NOT EXISTS (
                    SELECT 1 FROM questions q JOIN quizzes z ON z.id = q.quiz_id
                    WHERE q.bank_revision_id = r.id AND q.is_active AND z.status::text = 'PUBLISHED'
                      AND (z.due_date IS NULL OR z.due_date > :now))
                """
            ),
            {"c": course_id, "topics": topic_ids, "now": _now()},
        )).mappings().all()
    questions = []
    for row in rows:
        question = {
            "id": f"bank:{row['id']}", "origin": "BANK", "type": row["type"], "content": row["content"],
            "options": normalize_options(row["options"]), "interaction_config": _json(row["interaction_config"]) or {},
            "answer_key": _json(row["answer_key"]) or {}, "grading_config": _json(row["grading_config"]) or {},
            "explanation": row["explanation"], "topic_id": row["topic_id"], "lesson_id": None, "source": None,
        }
        if question["type"] in GRADABLE_TYPES and well_formed(question):
            questions.append(question)
    return questions


def ai_pool(job: dict[str, Any], topic_id: str | None, lesson_id: str | None) -> list[dict[str, Any]]:
    pool = []
    for index, item in enumerate((job.get("content") or {}).get("questions") or []):
        source = item.get("ai_source") or {}
        pool.append({
            "id": f"ai:{job['id']}:{index}", "origin": "AI", "type": item["type"], "content": item["content"],
            "options": item.get("options") or [], "interaction_config": item.get("interaction_config") or {},
            "answer_key": item.get("answer_key") or {}, "grading_config": item.get("grading_config") or {},
            "explanation": item.get("explanation"), "topic_id": item.get("topic_id") or topic_id,
            "lesson_id": source.get("lesson_id") or lesson_id, "source": item.get("ai_source"),
        })
    return pool


async def recently_seen(user_id: str, course_id: str) -> set[str]:
    async with connect() as conn:
        rows = (await conn.execute(
            text("SELECT questions FROM practice_sessions WHERE user_id = :u AND course_id = :c ORDER BY created_at DESC LIMIT 3"),
            {"u": user_id, "c": course_id},
        )).scalars().all()
    return {question["id"] for value in rows for question in (_json(value) or [])}


async def load_session(session_id: str, user_id: str) -> dict[str, Any]:
    async with connect() as conn:
        row = (await conn.execute(
            text(
                """
                SELECT p.*, COALESCE(t.name, l.title) AS topic_name FROM practice_sessions p
                LEFT JOIN course_question_topics t ON t.id = p.topic_id LEFT JOIN lessons l ON l.id = p.lesson_id
                WHERE p.id = :id AND p.user_id = :u
                """
            ),
            {"id": session_id, "u": user_id},
        )).mappings().first()
    if not row:
        raise PracticeError(404, "Không tìm thấy bài luyện tập.")
    return dict(row)


async def open_session(user_id: str, course_id: str, topic_id: str | None, lesson_id: str | None) -> dict[str, Any] | None:
    async with connect() as conn:
        session_id = (await conn.execute(
            text(
                """
                SELECT id FROM practice_sessions WHERE user_id = :u AND course_id = :c AND status = 'IN_PROGRESS'
                  AND topic_id IS NOT DISTINCT FROM :t AND lesson_id IS NOT DISTINCT FROM :l AND created_at > :since
                ORDER BY created_at DESC LIMIT 1
                """
            ),
            {"u": user_id, "c": course_id, "t": topic_id, "l": lesson_id, "since": _now() - timedelta(hours=RESUME_HOURS)},
        )).scalar()
    return await load_session(session_id, user_id) if session_id else None


async def create_session(user_id: str, course_id: str, topic_id: str | None, lesson_id: str | None, questions: list[dict[str, Any]]) -> dict[str, Any]:
    origins = {question["origin"] for question in questions}
    source = "MIXED" if len(origins) > 1 else origins.pop()
    session_id = str(uuid.uuid4())
    async with transaction() as conn:
        await conn.execute(
            text(
                """
                INSERT INTO practice_sessions (id, user_id, course_id, topic_id, lesson_id, source, questions, status, created_at)
                VALUES (:id, :u, :c, :t, :l, :source, CAST(:questions AS jsonb), 'IN_PROGRESS', :now)
                """
            ),
            {"id": session_id, "u": user_id, "c": course_id, "t": topic_id, "l": lesson_id, "source": source,
             "questions": json.dumps(questions, ensure_ascii=False, default=str), "now": _now()},
        )
    return await load_session(session_id, user_id)


async def submit(session_id: str, user_id: str, answers: dict[str, Any]) -> dict[str, Any]:
    row = await load_session(session_id, user_id)
    if row["status"] == "COMPLETED":
        return row
    questions = _json(row["questions"]) or []
    graded, correct, score = grade_session(questions, answers)
    async with transaction() as conn:
        await conn.execute(
            text(
                """
                UPDATE practice_sessions SET answers = CAST(:answers AS jsonb), score = :score, correct_count = :correct,
                    status = 'COMPLETED', completed_at = :now WHERE id = :id AND status = 'IN_PROGRESS'
                """
            ),
            {"answers": json.dumps(graded, ensure_ascii=False, default=str), "score": score, "correct": correct, "now": _now(), "id": session_id},
        )
    return await load_session(session_id, user_id)


async def report(session_id: str, user_id: str, question_id: str, reason: str) -> dict[str, Any]:
    row = await load_session(session_id, user_id)
    if question_id not in {question["id"] for question in _json(row["questions"]) or []}:
        raise PracticeError(404, "Câu hỏi không thuộc bài luyện tập này.")
    reports = [item for item in (_json(row.get("reports")) or []) if item["question_id"] != question_id]
    reports.append({"question_id": question_id, "reason": reason.strip()[:500], "at": datetime.now(timezone.utc).isoformat()})
    async with transaction() as conn:
        await conn.execute(text("UPDATE practice_sessions SET reports = CAST(:r AS jsonb) WHERE id = :id"),
                           {"r": json.dumps(reports, ensure_ascii=False), "id": session_id})
    return {**row, "reports": reports}


async def history(user_id: str, course_id: str, limit: int = 10) -> list[dict[str, Any]]:
    async with connect() as conn:
        rows = (await conn.execute(
            text(
                """
                SELECT p.id, p.topic_id, p.lesson_id, COALESCE(t.name, l.title) AS topic_name, p.source, p.status, p.score,
                       p.correct_count, jsonb_array_length(p.questions) AS total, p.created_at, p.completed_at
                FROM practice_sessions p LEFT JOIN course_question_topics t ON t.id = p.topic_id LEFT JOIN lessons l ON l.id = p.lesson_id
                WHERE p.user_id = :u AND p.course_id = :c ORDER BY p.created_at DESC LIMIT :n
                """
            ),
            {"u": user_id, "c": course_id, "n": limit},
        )).mappings().all()
    return [dict(row) for row in rows]


async def ai_job_for(user_id: str, course_id: str, topic_id: str | None, lesson_id: str | None, *, is_staff: bool) -> tuple[dict[str, Any], bool]:
    request = jobs.GenerationRequest("PRACTICE_SET", course_id, None if topic_id else lesson_id, None, {"topic_id": topic_id, "count": POOL_SIZE}, user_id)
    return await jobs.create_job(request, force=False, is_staff=is_staff)
