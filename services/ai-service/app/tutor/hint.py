"""Chế độ gợi ý: câu hỏi gần như chép đề một bài tập chưa tới hạn thì AI Tutor chỉ gợi ý, không giải hộ.

Hai điều kiện (hiệu chỉnh trên khóa demo): cosine với đề >= TUTOR_HINT_SIMILARITY và câu hỏi đủ dài
(>= TUTOR_HINT_MIN_TERMS từ khóa đặc trưng). Câu chép / diễn đạt lại đề đạt 0.90–0.96; câu hỏi khái niệm
ngắn cùng chủ đề ("Engagement Score tính trong bao nhiêu ngày?") đạt tới 0.89 nhưng chỉ 4–9 từ khóa,
nên vẫn được trả lời bình thường.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from datetime import datetime

from sqlalchemy import text

from ..config import get_settings
from ..db import connect
from ..rag.embeddings import embedder
from ..rag.retrieve import cosine
from ..rag.snippets import query_terms
from .guards import utc_now_naive

# (assignment_id, updated_at) -> vector đề bài; đề ít thay đổi nên giữ trong bộ nhớ tiến trình.
_vectors: dict[tuple[str, datetime], list[float]] = {}
_MAX_CACHE = 2000


@dataclass(frozen=True)
class OpenAssignment:
    id: str
    title: str
    description: str
    updated_at: datetime

    @property
    def prompt_text(self) -> str:
        return f"{self.title}\n{self.description}"[:1500]


async def open_assignments(course_id: str) -> list[OpenAssignment]:
    async with connect() as conn:
        rows = (await conn.execute(
            text("SELECT id, title, COALESCE(description, '') AS description, updated_at FROM assignments WHERE course_id = :c AND due_date > :now"),
            {"c": course_id, "now": utc_now_naive()},
        )).all()
    return [OpenAssignment(row.id, row.title, row.description, row.updated_at) for row in rows]


def best_match(question_vector: list[float], items: list[tuple[OpenAssignment, list[float]]]) -> tuple[OpenAssignment | None, float]:
    best: tuple[OpenAssignment | None, float] = (None, 0.0)
    for assignment, vector in items:
        score = cosine(question_vector, vector)
        if score > best[1]:
            best = (assignment, score)
    return best


async def matching_assignment(question: str, course_id: str) -> tuple[OpenAssignment | None, float]:
    """Bài tập chưa tới hạn mà câu hỏi gần như là đề của nó (None nếu không có)."""
    settings = get_settings()
    if len(query_terms(question)) < settings.tutor_hint_min_terms:
        return None, 0.0
    assignments = await open_assignments(course_id)
    if not assignments:
        return None, 0.0
    model = embedder()
    missing = [a for a in assignments if (a.id, a.updated_at) not in _vectors]
    if missing:
        vectors = await asyncio.to_thread(model.embed_passages, [a.prompt_text for a in missing])
        if len(_vectors) + len(missing) > _MAX_CACHE:
            _vectors.clear()
        for assignment, vector in zip(missing, vectors):
            _vectors[(assignment.id, assignment.updated_at)] = vector
    question_vector = await asyncio.to_thread(model.embed_query, question)
    assignment, score = best_match(question_vector, [(a, _vectors[(a.id, a.updated_at)]) for a in assignments])
    if assignment is None or score < settings.tutor_hint_similarity:
        return None, score
    return assignment, score
