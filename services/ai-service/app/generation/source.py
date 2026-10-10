"""Nguồn nội dung của một bài học cho các tác vụ sinh nội dung: văn bản bài học + các đoạn tài liệu đính kèm đã index.

`fingerprint()` là hash của đúng phần văn bản đưa cho LLM; nội dung bài hoặc tài liệu đổi thì hash đổi
(dùng cho cache kết quả và cảnh báo "Tóm tắt có thể đã cũ").
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass, field

from sqlalchemy import text

from ..db import connect
from ..rag.extract import html_to_text


@dataclass(frozen=True)
class Segment:
    text: str
    label: str  # "Bài học" hoặc tên file tài liệu
    page: int | None = None
    material_id: str | None = None
    lesson_id: str | None = None

    def citation(self) -> str:
        return f"{self.label}, trang {self.page}" if self.page else self.label


@dataclass
class LessonSource:
    lesson_id: str
    course_id: str
    title: str
    segments: list[Segment] = field(default_factory=list)

    @property
    def char_count(self) -> int:
        return sum(len(segment.text) for segment in self.segments)

    def fingerprint(self) -> str:
        digest = hashlib.sha256(self.title.encode())
        for segment in self.segments:
            digest.update(f"\x1f{segment.label}\x1e{segment.page or ''}\x1e{segment.text}".encode())
        return digest.hexdigest()


def split_text(value: str, limit: int) -> list[str]:
    """Cắt văn bản dài theo đoạn văn, không vượt `limit` ký tự mỗi phần."""
    parts: list[str] = []
    current = ""
    for paragraph in value.split("\n"):
        while len(paragraph) > limit:
            if current:
                parts.append(current)
                current = ""
            parts.append(paragraph[:limit])
            paragraph = paragraph[limit:]
        if len(current) + len(paragraph) + 1 > limit and current:
            parts.append(current)
            current = ""
        current = f"{current}\n{paragraph}" if current else paragraph
    if current.strip():
        parts.append(current)
    return [part.strip() for part in parts if part.strip()]


def batches(segments: list[Segment], max_chars: int) -> list[list[Segment]]:
    """Gom các đoạn liên tiếp thành nhóm không quá `max_chars` (bước map của map-reduce)."""
    groups: list[list[Segment]] = []
    current: list[Segment] = []
    size = 0
    for segment in segments:
        pieces = [segment] if len(segment.text) <= max_chars else [
            Segment(piece, segment.label, segment.page, segment.material_id, segment.lesson_id) for piece in split_text(segment.text, max_chars)
        ]
        for piece in pieces:
            if current and size + len(piece.text) > max_chars:
                groups.append(current)
                current, size = [], 0
            current.append(piece)
            size += len(piece.text)
    if current:
        groups.append(current)
    return groups


def render(segments: list[Segment]) -> str:
    return "\n\n".join(f"[Nguồn: {segment.citation()}]\n{segment.text}" for segment in segments)


async def load_lesson_source(lesson_id: str) -> LessonSource | None:
    async with connect() as conn:
        lesson = (await conn.execute(
            text("SELECT id, course_id, title, content FROM lessons WHERE id = :id"), {"id": lesson_id},
        )).mappings().first()
        if not lesson:
            return None
        chunks = (await conn.execute(
            text(
                """
                SELECT c.content_chunk, c.page, m.id AS material_id, m.file_name
                FROM vector_store_chunks c JOIN course_materials m ON m.id = c.material_id
                WHERE m.lesson_id = :id AND c.source_type = 'MATERIAL'
                ORDER BY m.uploaded_at, m.id, c.chunk_index
                """
            ),
            {"id": lesson_id},
        )).mappings().all()
    source = LessonSource(lesson["id"], lesson["course_id"], lesson["title"])
    body = html_to_text(lesson["content"] or "").strip()
    if body:
        source.segments.append(Segment(body, "Bài học", lesson_id=lesson["id"]))
    for chunk in chunks:
        if chunk["content_chunk"].strip():
            source.segments.append(Segment(chunk["content_chunk"].strip(), chunk["file_name"], chunk["page"], chunk["material_id"], lesson["id"]))
    return source
