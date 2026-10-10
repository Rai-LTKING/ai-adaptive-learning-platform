"""Sinh câu hỏi trắc nghiệm từ tài liệu khóa học (dùng cho QUIZ_DRAFT của giảng viên và PRACTICE_SET luyện tập).

Quy trình: lấy đoạn nguồn (bài học / chủ đề) -> LLM sinh câu hỏi JSON kèm `source_ref` -> kiểm tra từng câu
(một lựa chọn đúng 1 đáp án, lựa chọn không trùng, đáp án nằm trong lựa chọn, cấm "tất cả các đáp án trên"...)
-> loại câu trùng với ngân hàng đề / quiz của khóa (cosine e5) -> đổi sang đúng định dạng câu hỏi của lms-api.
Thiếu câu thì sinh bù đúng 1 lần.
"""

from __future__ import annotations

import asyncio
import math
import re
import unicodedata
from dataclasses import dataclass, field
from typing import Any, Literal

from pydantic import BaseModel, Field
from sqlalchemy import text

from ..config import get_settings
from ..db import connect
from ..rag.embeddings import embedder
from ..rag.retrieve import cosine, retrieve
from ..state import ModelState
from .jobs import JobContext
from .prompts import SYSTEM_PROMPT
from .source import Segment, load_lesson_source, split_text
from .structured import GenerationError, generate_json

GENERATABLE_TYPES = ("SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE", "SHORT_ANSWER", "FILL_BLANK")
TYPE_LABELS = {
    "SINGLE_CHOICE": "một lựa chọn đúng", "MULTIPLE_CHOICE": "nhiều lựa chọn đúng", "TRUE_FALSE": "đúng/sai",
    "SHORT_ANSWER": "trả lời ngắn", "FILL_BLANK": "điền vào chỗ trống",
}
DIFFICULTIES = ("EASY", "MEDIUM", "HARD")
BLOOM_LEVELS = ("REMEMBER", "UNDERSTAND", "APPLY", "ANALYZE", "EVALUATE", "CREATE")
BANNED_OPTIONS = (
    "tat ca cac dap an", "tat ca dap an", "tat ca deu dung", "tat ca deu sai", "ca a va b", "ca hai dap an", "khong co dap an nao",
    "khong dap an nao", "all of the above", "none of the above", "both a and b",
)
CONTEXT_CHARS = 22_000
CHUNK_CHARS = 1_500
MAX_PER_CALL = 10
BLANK = re.compile(r"_{3,}")
SOURCE_MARK = re.compile(r"\s*\[(?:Nguồn:\s*)?S\d+\]", re.IGNORECASE)
VECTOR_CACHE_SIZE = 5000

# Vector của câu hỏi đã có (theo nội dung) để không phải embed lại toàn bộ ngân hàng đề ở mỗi tác vụ.
_vector_cache: dict[str, list[float]] = {}


class GenQuestion(BaseModel):
    type: Literal["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE", "SHORT_ANSWER", "FILL_BLANK"]
    content: str = Field(min_length=5, max_length=2000)
    options: list[str] = Field(default_factory=list, max_length=8)
    correct: list[str] = Field(default_factory=list, max_length=8)
    answer: str | None = Field(default=None, max_length=20)
    accepted_answers: list[str] = Field(default_factory=list, max_length=8)
    explanation: str = Field(default="", max_length=2000)
    difficulty: Literal["EASY", "MEDIUM", "HARD"] = "MEDIUM"
    bloom_level: Literal["REMEMBER", "UNDERSTAND", "APPLY", "ANALYZE", "EVALUATE", "CREATE"] = "UNDERSTAND"
    source_ref: str | None = Field(default=None, max_length=20)


class GenBatch(BaseModel):
    questions: list[GenQuestion] = Field(min_length=1, max_length=MAX_PER_CALL + 5)


@dataclass
class Slot:
    """Yêu cầu cho một nhóm câu: số câu, loại cho phép, độ khó / Bloom (None = AI tự phân bổ), chủ đề, điểm."""

    count: int
    types: list[str]
    difficulty: str | None = None
    bloom: str | None = None
    topic_id: str | None = None
    topic_name: str | None = None
    points: float = 1.0

    def describe(self) -> str:
        parts = [f"{self.count} câu", "loại " + " hoặc ".join(f"{t} ({TYPE_LABELS[t]})" for t in self.types)]
        if self.difficulty:
            parts.append(f"độ khó {self.difficulty}")
        if self.bloom:
            parts.append(f"mức Bloom {self.bloom}")
        if self.topic_name:
            parts.append(f"chủ đề “{self.topic_name}”")
        return ", ".join(parts)


@dataclass
class SourceChunk:
    ref: str
    text: str
    title: str
    page: int | None = None
    lesson_id: str | None = None
    material_id: str | None = None

    def info(self) -> dict[str, Any]:
        return {"ref": self.ref, "title": self.title, "page": self.page, "lesson_id": self.lesson_id, "material_id": self.material_id,
                "snippet": self.text[:300]}


@dataclass
class Outcome:
    questions: list[dict[str, Any]] = field(default_factory=list)
    rejected: list[dict[str, str]] = field(default_factory=list)


# ---------------------------------------------------------------- kiểm tra + chuyển đổi (thuần, có unit test)


def norm(value: str) -> str:
    """Chuẩn hóa để so trùng: bỏ dấu, chữ thường, gộp khoảng trắng, bỏ dấu câu cuối."""
    folded = unicodedata.normalize("NFD", value.replace("đ", "d").replace("Đ", "D"))
    folded = "".join(ch for ch in folded if unicodedata.category(ch) != "Mn").lower()
    return re.sub(r"\s+", " ", folded).strip().rstrip(".;:!?").strip()


def _option_issue(options: list[str]) -> str | None:
    cleaned = [option.strip() for option in options]
    if len(cleaned) < 3 or len(cleaned) > 6:
        return "Cần 3–6 lựa chọn."
    if any(not option for option in cleaned):
        return "Có lựa chọn rỗng."
    if len({norm(option) for option in cleaned}) != len(cleaned):
        return "Các lựa chọn bị trùng nhau."
    if any(any(banned in norm(option) for banned in BANNED_OPTIONS) for option in cleaned):
        return "Không dùng lựa chọn kiểu “Tất cả các đáp án trên”."
    return None


def validate(question: GenQuestion, *, allowed_types: list[str], refs: set[str]) -> str | None:
    """Lý do loại câu hỏi (tiếng Việt), hoặc None nếu hợp lệ."""
    if question.type not in allowed_types:
        return f"Loại {question.type} không nằm trong các loại được yêu cầu."
    if len(question.content.strip()) < 10:
        return "Nội dung câu hỏi quá ngắn."
    if len(question.explanation.strip()) < 10:
        return "Thiếu giải thích đáp án."
    if refs and (question.source_ref or "").strip().upper() not in refs:
        return "Không chỉ ra đoạn tài liệu làm căn cứ."
    if question.type in ("SINGLE_CHOICE", "MULTIPLE_CHOICE"):
        issue = _option_issue(question.options)
        if issue:
            return issue
        keys = {norm(option) for option in question.options}
        correct = {norm(value) for value in question.correct}
        if not correct or not correct <= keys:
            return "Đáp án đúng không nằm trong các lựa chọn."
        if question.type == "SINGLE_CHOICE" and len(correct) != 1:
            return "Câu một lựa chọn phải có đúng 1 đáp án đúng."
        if question.type == "MULTIPLE_CHOICE" and len(correct) >= len(keys):
            return "Câu nhiều lựa chọn không được đúng tất cả các lựa chọn."
        return None
    if question.type == "TRUE_FALSE":
        return None if norm(question.answer or "") in ("true", "false", "dung", "sai") else "Câu đúng/sai thiếu đáp án."
    answers = [answer.strip() for answer in question.accepted_answers if answer.strip()]
    if not answers:
        return "Thiếu đáp án chấp nhận được."
    if any(len(answer) > 80 for answer in answers):
        return "Đáp án trả lời ngắn quá dài (tối đa 80 ký tự)."
    if question.type == "FILL_BLANK" and len(BLANK.findall(question.content)) != 1:
        return "Câu điền khuyết phải có đúng một chỗ trống “____”."
    return None


def clean(value: str) -> str:
    """Bỏ mã đoạn nguồn ([S1]) mà LLM đôi khi chèn vào nội dung / giải thích."""
    return SOURCE_MARK.sub("", value).strip()


def to_contract(question: GenQuestion, *, points: float, topic_id: str | None, source: SourceChunk | None) -> dict[str, Any]:
    """Đổi sang đúng các trường của questionInputSchema (lms-api) + ai_source."""
    base: dict[str, Any] = {
        "type": question.type,
        "content": clean(question.content),
        "explanation": clean(question.explanation),
        "points": points,
        "difficulty": question.difficulty,
        "bloom_level": question.bloom_level,
        "topic_id": topic_id,
        "options": [],
        "interaction_config": {},
        "grading_config": {},
        "ai_source": source.info() if source else None,
    }
    if question.type in ("SINGLE_CHOICE", "MULTIPLE_CHOICE"):
        options = [{"id": chr(65 + index), "text": option.strip()} for index, option in enumerate(question.options)]
        correct = {norm(value) for value in question.correct}
        ids = [option["id"] for option in options if norm(option["text"]) in correct]
        base["options"] = options
        if question.type == "SINGLE_CHOICE":
            base["answer_key"] = {"optionId": ids[0]}
        else:
            base["answer_key"] = {"optionIds": ids}
            base["grading_config"] = {"mode": "PARTIAL_WITH_PENALTY"}
    elif question.type == "TRUE_FALSE":
        base["answer_key"] = {"value": "true" if norm(question.answer or "") in ("true", "dung") else "false"}
    else:
        answers = list(dict.fromkeys(answer.strip() for answer in question.accepted_answers if answer.strip()))
        base["grading_config"] = {"caseSensitive": False, "accentSensitive": True, "collapseWhitespace": True}
        if question.type == "SHORT_ANSWER":
            base["answer_key"] = {"acceptedAnswers": answers}
        else:
            base["content"] = BLANK.sub("____", base["content"])
            base["interaction_config"] = {"blanks": [{"id": "blank-1", "text": "", "label": "Chỗ trống 1"}]}
            base["answer_key"] = {"blanks": [{"id": "blank-1", "acceptedAnswers": answers}]}
    return base


def split_counts(total: int, weights: dict[str, float]) -> dict[str, int]:
    """Chia `total` câu theo tỷ lệ (phương pháp phần dư lớn nhất)."""
    if total <= 0 or not weights:
        return {}
    weight_sum = sum(weights.values()) or 1
    raw = {key: total * value / weight_sum for key, value in weights.items()}
    counts = {key: math.floor(value) for key, value in raw.items()}
    for key in sorted(raw, key=lambda k: raw[k] - counts[k], reverse=True)[: total - sum(counts.values())]:
        counts[key] += 1
    return {key: value for key, value in counts.items() if value > 0}


def duplicates(candidates: list[list[float]], existing: list[list[float]], threshold: float) -> list[float]:
    """Độ giống lớn nhất của từng câu mới với câu đã có và với các câu mới đứng trước nó."""
    result = []
    for index, vector in enumerate(candidates):
        pool = existing + candidates[:index]
        result.append(max((cosine(vector, other) for other in pool), default=0.0))
    return result


# ---------------------------------------------------------------- nguồn + gọi LLM


async def gather_sources(course_id: str, lesson_ids: list[str], topic_names: list[str]) -> list[SourceChunk]:
    segments: list[tuple[Segment, str]] = []
    for lesson_id in lesson_ids:
        source = await load_lesson_source(lesson_id)
        if source:
            segments.extend((segment, source.title if segment.label == "Bài học" else segment.label) for segment in source.segments)
    for topic_name in topic_names if ModelState.ready.is_set() else []:
        try:
            hits = await retrieve(topic_name, [course_id], limit=max(3, 8 // len(topic_names)))
        except Exception:  # noqa: BLE001 - Qdrant lỗi: vẫn dùng nội dung các bài đã chọn
            hits = []
        for hit in hits:
            if (hit.dense_score or 0) >= get_settings().rag_min_dense:
                title = hit.source_title if hit.source_type == "MATERIAL" else (hit.lesson_title or hit.source_title)
                segments.append((Segment(hit.text, hit.source_title, hit.page, hit.material_id, hit.lesson_id), title))
    chunks: list[SourceChunk] = []
    seen: set[str] = set()
    used = 0
    for segment, title in segments:
        for piece in split_text(segment.text, CHUNK_CHARS):
            key = norm(piece)[:200]
            if key in seen or used + len(piece) > CONTEXT_CHARS:
                continue
            seen.add(key)
            used += len(piece)
            chunks.append(SourceChunk(f"S{len(chunks) + 1}", piece, title, segment.page, segment.lesson_id, segment.material_id))
    return chunks


async def existing_vectors(course_id: str) -> list[list[float]]:
    """Câu hỏi đã có trong khóa (quiz + ngân hàng đề), tối đa 400 câu gần nhất, để loại câu AI sinh bị trùng."""
    async with connect() as conn:
        rows = (await conn.execute(
            text(
                """
                (SELECT q.content, q.updated_at AS at FROM questions q JOIN quizzes z ON z.id = q.quiz_id LEFT JOIN lessons l ON l.id = z.lesson_id
                 WHERE COALESCE(z.course_id, l.course_id) = :c AND q.is_active)
                UNION ALL
                (SELECT r.content, r.created_at AS at FROM question_bank_revisions r JOIN question_bank_items i ON i.id = r.item_id
                 WHERE i.course_id = :c AND NOT i.is_archived AND r.version = i.current_version)
                ORDER BY at DESC LIMIT 400
                """
            ),
            {"c": course_id},
        )).scalars().all()
    texts = [value for value in rows if value and value.strip()]
    if not texts or not ModelState.ready.is_set():
        return []
    missing = [value for value in dict.fromkeys(texts) if value not in _vector_cache]
    if missing:
        for value, vector in zip(missing, await asyncio.to_thread(embedder().embed_passages, missing)):
            if len(_vector_cache) >= VECTOR_CACHE_SIZE:
                _vector_cache.pop(next(iter(_vector_cache)))
            _vector_cache[value] = vector
    return [_vector_cache[value] for value in texts if value in _vector_cache]


def _prompt(slots: list[Slot], chunks: list[SourceChunk], avoid: list[str], language_note: str) -> str:
    sources = "\n\n".join(f"[{chunk.ref}] ({chunk.title}{f', trang {chunk.page}' if chunk.page else ''})\n{chunk.text}" for chunk in chunks)
    avoid_text = ("\nKHÔNG lặp lại các câu sau:\n" + "\n".join(f"- {item[:200]}" for item in avoid[:30])) if avoid else ""
    return (
        "Soạn câu hỏi kiểm tra cho sinh viên đại học dựa DUY NHẤT vào các đoạn tài liệu bên dưới.\n"
        "Yêu cầu:\n" + "\n".join(f"- {slot.describe()}" for slot in slots) + "\n"
        "Quy tắc:\n"
        "- Mỗi câu phải trả lời được từ đúng một đoạn nguồn; ghi mã đoạn đó vào `source_ref` (ví dụ \"S2\").\n"
        "- SINGLE_CHOICE / MULTIPLE_CHOICE: 4 lựa chọn ngắn gọn, không trùng nhau, phương án nhiễu hợp lý; `correct` là văn bản CHÍNH XÁC "
        "của (các) lựa chọn đúng. SINGLE_CHOICE có đúng 1 đáp án đúng. Không dùng “Tất cả các đáp án trên”, “Cả A và B”.\n"
        "- TRUE_FALSE: `answer` là \"true\" hoặc \"false\", `options` để trống.\n"
        "- SHORT_ANSWER: `accepted_answers` gồm 1–3 cách viết đúng, mỗi cách ≤ 5 từ.\n"
        "- FILL_BLANK: nội dung có đúng một chỗ trống viết là ____ ; `accepted_answers` là từ/cụm từ điền vào.\n"
        "- `explanation`: 1–3 câu giải thích vì sao đáp án đúng, dựa trên tài liệu.\n"
        "- `difficulty` ∈ EASY/MEDIUM/HARD, `bloom_level` ∈ REMEMBER/UNDERSTAND/APPLY/ANALYZE/EVALUATE/CREATE, đúng với yêu cầu.\n"
        f"- {language_note}{avoid_text}\n"
        'Cấu trúc JSON: {"questions": [{"type": "SINGLE_CHOICE", "content": "...", "options": ["..."], "correct": ["..."], "answer": null, '
        '"accepted_answers": [], "explanation": "...", "difficulty": "MEDIUM", "bloom_level": "UNDERSTAND", "source_ref": "S1"}]}\n\n'
        f"ĐOẠN TÀI LIỆU:\n{sources}"
    )


def _match_slot(question: GenQuestion, slots: list[Slot], used: dict[int, int]) -> int | None:
    """Gán câu vào nhóm yêu cầu còn thiếu: ưu tiên khớp loại + độ khó + Bloom, rồi nới dần."""
    for strict in (3, 2, 1):
        for index, slot in enumerate(slots):
            if used.get(index, 0) >= slot.count or question.type not in slot.types:
                continue
            if strict >= 2 and slot.difficulty and slot.difficulty != question.difficulty:
                continue
            if strict >= 3 and slot.bloom and slot.bloom != question.bloom_level:
                continue
            return index
    return None


async def generate_questions(ctx: JobContext, *, course_id: str, slots: list[Slot], chunks: list[SourceChunk], start: int = 20, end: int = 90) -> Outcome:
    if not chunks:
        raise GenerationError("Không tìm thấy nội dung tài liệu để soạn câu hỏi. Hãy chọn bài học có nội dung hoặc tài liệu đã xử lý.")
    requested = sum(slot.count for slot in slots)
    threshold = get_settings().quiz_dedupe_similarity
    existing = await existing_vectors(course_id)
    refs = {chunk.ref for chunk in chunks}
    by_ref = {chunk.ref: chunk for chunk in chunks}
    outcome = Outcome()
    used: dict[int, int] = {}
    accepted_texts: list[str] = []
    accepted_vectors: list[list[float]] = []
    for round_index in range(2):  # lượt đầu + 1 lượt sinh bù
        missing = [Slot(slot.count - used.get(i, 0), slot.types, slot.difficulty, slot.bloom, slot.topic_id, slot.topic_name, slot.points)
                   for i, slot in enumerate(slots) if slot.count - used.get(i, 0) > 0]
        if not missing:
            break
        batches: list[list[Slot]] = []
        current: list[Slot] = []
        for slot in missing:
            if current and sum(s.count for s in current) + slot.count > MAX_PER_CALL:
                batches.append(current)
                current = []
            current.append(slot)
        batches.append(current)
        for batch_index, batch in enumerate(batches):
            note = "Viết tiếng Việt, giữ nguyên thuật ngữ chuyên ngành/tiếng Anh như trong tài liệu."
            if round_index:
                note += " Đây là lượt bổ sung: các câu trước bị loại vì sai định dạng hoặc trùng, hãy viết câu khác hẳn."
            result = await generate_json(
                [{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": _prompt(batch, chunks, accepted_texts, note)}],
                GenBatch,
                feature=ctx.spec.feature,
                user_id=ctx.job["requested_by"],
                course_id=course_id,
                stats=ctx.stats,
                temperature=0.5,
                max_tokens=12000,
            )
            fresh: list[tuple[GenQuestion, int]] = []
            for question in result.questions:
                reason = validate(question, allowed_types=sorted({t for s in slots for t in s.types}), refs=refs)
                slot_index = None if reason else _match_slot(question, slots, used)
                if reason is None and slot_index is None:
                    reason = "Vượt số câu yêu cầu cho loại / độ khó này."
                if reason:
                    outcome.rejected.append({"content": question.content[:300], "reason": reason})
                    continue
                used[slot_index] = used.get(slot_index, 0) + 1
                fresh.append((question, slot_index))
            if fresh and ModelState.ready.is_set():
                vectors = await asyncio.to_thread(embedder().embed_passages, [q.content for q, _ in fresh])
                scores = duplicates(vectors, existing + accepted_vectors, threshold)
            else:
                vectors, scores = [[] for _ in fresh], [0.0 for _ in fresh]
            for (question, slot_index), vector, score in zip(fresh, vectors, scores):
                if score > threshold:
                    used[slot_index] -= 1
                    accepted_texts.append(question.content)  # lượt sinh bù được dặn tránh cả câu bị trùng
                    outcome.rejected.append({"content": question.content[:300], "reason": f"Trùng với câu đã có (độ giống {score:.2f})."})
                    continue
                slot = slots[slot_index]
                outcome.questions.append(to_contract(question, points=slot.points, topic_id=slot.topic_id, source=by_ref.get((question.source_ref or "").upper())))
                accepted_texts.append(question.content)
                if vector:
                    accepted_vectors.append(vector)
            done = min(requested, len(outcome.questions))
            await ctx.progress(start + (end - start) * done // max(1, requested))
    return outcome
