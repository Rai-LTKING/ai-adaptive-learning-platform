"""QUIZ_DRAFT: giảng viên tạo câu hỏi bằng AI cho quiz (theo bài / chủ đề, hoặc theo ma trận đề của quiz).

Kết quả là danh sách câu đã kiểm tra + danh sách câu bị loại kèm lý do. Giảng viên chọn câu muốn dùng, lms-api
(`POST /api/quizzes/:id/ai-drafts`) kiểm tra lại bằng questionContractSchema rồi thêm vào quiz nháp với
is_ai_generated = true. AI không bao giờ tự công bố quiz.
"""

from __future__ import annotations

import json
from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator
from sqlalchemy import text

from ...db import connect
from ..jobs import GenerationRequest, JobContext
from ..questions import (
    CODE_LANGUAGES, DIFFICULTIES, GENERATABLE_TYPES, GenerationStyle, QuestionTypeName, Slot, gather_sources, generate_questions, split_counts,
)
from ..registry import GeneratorSpec, register
from ..source import load_lesson_source
from ..structured import GenerationError

MAX_COUNT = 30
BLUEPRINT_MAX = 60  # soạn bù theo ma trận: mỗi lượt tối đa 60 câu (LLM vẫn được gọi theo lô 10 câu)
DEFAULT_DIFFICULTY = {"EASY": 3, "MEDIUM": 5, "HARD": 2}


class QuizDraftParams(BaseModel):
    lesson_ids: list[str] = Field(default_factory=list, max_length=5)
    topic_id: str | None = None
    count: int = Field(default=5, ge=1, le=MAX_COUNT)
    types: list[QuestionTypeName] = Field(default_factory=lambda: ["SINGLE_CHOICE"], min_length=1)
    difficulty: dict[Literal["EASY", "MEDIUM", "HARD"], int] | None = None  # số câu mỗi mức; None = 30/50/20
    bloom_levels: list[Literal["REMEMBER", "UNDERSTAND", "APPLY", "ANALYZE", "EVALUATE", "CREATE"]] = Field(default_factory=list)
    use_blueprint: bool = False
    points: float = Field(default=1, gt=0, le=100)
    language: Literal["vi", "en"] = "vi"
    option_count: int = Field(default=4, ge=3, le=5)
    code_language: Literal[CODE_LANGUAGES] = "python"  # type: ignore[valid-type]
    instructions: str = Field(default="", max_length=500)
    # Số câu từng loại do giảng viên tự đặt; None = chia đều `count` cho các loại trong `types`.
    type_counts: dict[QuestionTypeName, int] | None = None

    @model_validator(mode="after")
    def _apply_type_counts(self) -> "QuizDraftParams":
        if self.type_counts is None:
            return self
        counts = {kind: n for kind, n in self.type_counts.items() if n > 0}
        if not counts:
            raise ValueError("Cần ít nhất một loại câu có số câu lớn hơn 0.")
        if sum(counts.values()) > MAX_COUNT:
            raise ValueError(f"Tổng số câu tối đa {MAX_COUNT}.")
        self.type_counts = counts
        self.types = list(counts)
        self.count = sum(counts.values())
        return self

    def style(self) -> GenerationStyle:
        return GenerationStyle(self.language, self.option_count, self.code_language, self.instructions)


class Plan(BaseModel):
    lesson_ids: list[str]
    topic_names: list[str]
    slots: list[dict[str, Any]]
    notes: list[str] = Field(default_factory=list)
    missing_total: int = 0  # soạn theo ma trận: tổng số câu ma trận còn thiếu (trước khi giới hạn mỗi lượt)


def type_queue(params: QuizDraftParams) -> list[str]:
    """Thứ tự loại câu cho từng câu: xoay vòng giữa các loại còn câu, để loại nào cũng rải đều qua các mức độ khó."""
    types = list(dict.fromkeys(params.types))
    left = dict(params.type_counts) if params.type_counts else {
        kind: params.count // len(types) + (1 if index < params.count % len(types) else 0) for index, kind in enumerate(types)
    }
    queue: list[str] = []
    while len(queue) < params.count and any(left.values()):
        for kind in types:
            if left.get(kind, 0) > 0:
                queue.append(kind)
                left[kind] -= 1
    return queue


def plan_slots(params: QuizDraftParams, topic_id: str | None, topic_name: str | None) -> list[Slot]:
    """Chia số câu theo độ khó (và Bloom nếu giảng viên chọn), rồi theo loại câu (số câu từng loại giảng viên đặt,
    hoặc chia đều), xoay vòng để loại nào cũng có câu ở nhiều mức độ khó."""
    if params.difficulty and sum(params.difficulty.values()) == params.count:
        by_level = {level: count for level, count in params.difficulty.items() if count > 0}
    else:
        by_level = split_counts(params.count, DEFAULT_DIFFICULTY)
    queue = type_queue(params)
    taken = 0
    slots: list[Slot] = []
    for level in DIFFICULTIES:
        count = by_level.get(level, 0)
        if not count:
            continue
        blooms = split_counts(count, {bloom: 1 for bloom in params.bloom_levels}) if params.bloom_levels else {None: count}
        for bloom, n in blooms.items():
            by_type: dict[str, int] = {}
            for kind in queue[taken:taken + n]:
                by_type[kind] = by_type.get(kind, 0) + 1
            taken += n
            slots.extend(Slot(k, [kind], level, bloom, topic_id, topic_name, params.points) for kind, k in by_type.items())
    return slots


async def blueprint_slots(quiz_id: str, params: QuizDraftParams) -> tuple[list[Slot], list[str], int]:
    """Các dòng ma trận đề còn thiếu câu (đã trừ câu đang có trong quiz khớp chủ đề / Bloom / độ khó / loại)."""
    async with connect() as conn:
        rows = (await conn.execute(
            text(
                """
                SELECT r.topic_id, t.name AS topic_name, r.bloom_level::text AS bloom, r.difficulty::text AS difficulty,
                       r.question_type::text AS qtype, r.target_count, r.points_per_question,
                       (SELECT COUNT(*) FROM questions q WHERE q.quiz_id = b.quiz_id AND q.is_active
                          AND (r.topic_id IS NULL OR q.topic_id = r.topic_id)
                          AND (r.bloom_level IS NULL OR q.bloom_level = r.bloom_level)
                          AND (r.difficulty IS NULL OR q.difficulty = r.difficulty)
                          AND (r.question_type IS NULL OR q.type = r.question_type)) AS existing
                FROM quiz_blueprints b JOIN quiz_blueprint_rows r ON r.blueprint_id = b.id
                LEFT JOIN course_question_topics t ON t.id = r.topic_id
                WHERE b.quiz_id = :q ORDER BY r.order_index
                """
            ),
            {"q": quiz_id},
        )).mappings().all()
    if not rows:
        raise GenerationError("Quiz chưa có ma trận đề. Hãy lập ma trận ở bước Phát hành hoặc dùng ma trận của quiz khác.")
    slots: list[Slot] = []
    notes: list[str] = []
    for row in rows:
        missing = int(row["target_count"]) - int(row["existing"])
        if missing <= 0:
            continue
        if row["qtype"] and row["qtype"] not in GENERATABLE_TYPES:
            notes.append(f"Bỏ qua {missing} câu loại {row['qtype']} (AI chưa hỗ trợ loại này).")
            continue
        types = [row["qtype"]] if row["qtype"] else list(params.types)
        slots.append(Slot(missing, types, row["difficulty"], row["bloom"], row["topic_id"], row["topic_name"], float(row["points_per_question"])))
    if not slots:
        raise GenerationError("Ma trận đề đã đủ câu cho các loại AI hỗ trợ.")
    total = sum(slot.count for slot in slots)
    if total > BLUEPRINT_MAX:
        notes.append(f"Ma trận còn thiếu {total} câu, lượt này tạo tối đa {BLUEPRINT_MAX} câu; thêm câu vào quiz rồi bấm “Soạn tiếp”.")
        budget = BLUEPRINT_MAX
        for slot in slots:
            slot.count = min(slot.count, budget)
            budget -= slot.count
        slots = [slot for slot in slots if slot.count > 0]
    return slots, notes, total


async def build_plan(request: GenerationRequest) -> tuple[Plan, list[Slot]]:
    params = QuizDraftParams.model_validate(request.params)
    async with connect() as conn:
        quiz_lesson = None
        if request.quiz_id:
            quiz_lesson = (await conn.execute(text("SELECT lesson_id FROM quizzes WHERE id = :id"), {"id": request.quiz_id})).scalar()
        topic = None
        if params.topic_id:
            topic = (await conn.execute(
                text("SELECT id, name FROM course_question_topics WHERE id = :id AND course_id = :c"), {"id": params.topic_id, "c": request.course_id},
            )).mappings().first()
            if not topic:
                raise GenerationError("Chủ đề không thuộc khóa học này.")
        lesson_ids = list(dict.fromkeys(params.lesson_ids or ([request.lesson_id] if request.lesson_id else []) or ([quiz_lesson] if quiz_lesson else [])))
        if not lesson_ids and topic:
            lesson_ids = list((await conn.execute(
                text("SELECT lesson_id FROM lesson_topics lt JOIN lessons l ON l.id = lt.lesson_id WHERE lt.topic_id = :t ORDER BY l.order_index LIMIT 5"),
                {"t": topic["id"]},
            )).scalars().all())
        if lesson_ids:
            valid = set((await conn.execute(
                text("SELECT id FROM lessons WHERE id = ANY(:ids) AND course_id = :c"), {"ids": lesson_ids, "c": request.course_id},
            )).scalars().all())
            if len(valid) != len(lesson_ids):
                raise GenerationError("Có bài học không thuộc khóa học này.")
    notes: list[str] = []
    missing_total = 0
    if params.use_blueprint:
        if not request.quiz_id:
            raise GenerationError("Tạo theo ma trận đề cần mở từ một quiz.")
        slots, notes, missing_total = await blueprint_slots(request.quiz_id, params)
    else:
        slots = plan_slots(params, topic["id"] if topic else None, topic["name"] if topic else None)
    topic_names = list(dict.fromkeys([topic["name"]] if topic else [slot.topic_name for slot in slots if slot.topic_name]))
    if not lesson_ids and not topic_names:
        raise GenerationError("Hãy chọn ít nhất một bài học hoặc chủ đề làm nguồn.")
    plan = Plan(lesson_ids=lesson_ids, topic_names=topic_names, notes=notes, missing_total=missing_total,
                slots=[slot.__dict__ for slot in slots])
    return plan, slots


async def source_text(request: GenerationRequest) -> str:
    plan, _slots = await build_plan(request)
    fingerprints = []
    for lesson_id in plan.lesson_ids:
        source = await load_lesson_source(lesson_id)
        fingerprints.append(source.fingerprint() if source else lesson_id)
    return json.dumps({"plan": plan.model_dump(), "lessons": fingerprints}, sort_keys=True, ensure_ascii=False)


async def run(ctx: JobContext) -> dict[str, Any]:
    request = GenerationRequest(ctx.job["kind"], ctx.job["course_id"], ctx.job["lesson_id"], ctx.job["quiz_id"], ctx.params, ctx.job["requested_by"])
    plan, slots = await build_plan(request)
    chunks = await gather_sources(request.course_id, plan.lesson_ids, plan.topic_names)
    await ctx.progress(20)
    params = QuizDraftParams.model_validate(ctx.params)
    outcome = await generate_questions(ctx, course_id=request.course_id, slots=slots, chunks=chunks, style=params.style())
    if not outcome.questions:
        reasons = "; ".join(sorted({item["reason"] for item in outcome.rejected})[:3])
        raise GenerationError(f"AI chưa tạo được câu hợp lệ nào ({reasons or 'không rõ lý do'}). Hãy thử lại hoặc đổi nguồn.")
    return {
        "questions": outcome.questions,
        "rejected": outcome.rejected,
        "requested": sum(slot.count for slot in slots),
        "missing_total": plan.missing_total,
        "notes": plan.notes + (
            ["Câu lập trình: hãy chạy thử lời giải với các test case trước khi phát hành."] if any(q["type"] == "CODE" for q in outcome.questions) else []
        ),
        "blueprint": params.use_blueprint,
        "inserted": [],
    }


SPEC = register(GeneratorSpec(
    kind="QUIZ_DRAFT",
    version="quiz-v2",
    audience="staff",
    feature="GEN_QUIZ",
    needs_lesson=False,
    source_text=source_text,
    run=run,
    params_model=QuizDraftParams,
))
