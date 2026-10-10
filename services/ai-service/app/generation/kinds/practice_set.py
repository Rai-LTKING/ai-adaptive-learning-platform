"""PRACTICE_SET: kho câu luyện tập do AI soạn cho một chủ đề / bài (dùng khi ngân hàng đề không đủ câu).

Kho được sinh một lần và dùng chung cho mọi sinh viên của khóa (cache theo nội dung nguồn); mỗi lượt luyện tập
lấy ngẫu nhiên vài câu. Sinh viên không đọc được kho trực tiếp (có đáp án), chỉ nhận câu hỏi qua bài luyện tập.
"""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field

from ..jobs import GenerationRequest, JobContext
from ..questions import gather_sources, generate_questions
from ..registry import GeneratorSpec, register
from ..structured import GenerationError
from .quiz_draft import build_plan
from .quiz_draft import source_text as quiz_source_text

POOL_TYPES = ["SINGLE_CHOICE", "TRUE_FALSE", "MULTIPLE_CHOICE"]


class PracticeSetParams(BaseModel):
    topic_id: str | None = None
    count: int = Field(default=10, ge=3, le=15)


def as_quiz_request(request: GenerationRequest) -> GenerationRequest:
    params = PracticeSetParams.model_validate(request.params)
    return GenerationRequest(
        "QUIZ_DRAFT", request.course_id, request.lesson_id, None,
        {"topic_id": params.topic_id, "count": params.count, "types": POOL_TYPES, "difficulty": {"EASY": 4, "MEDIUM": 4, "HARD": params.count - 8}
         if params.count >= 10 else None},
        request.user_id,
    )


async def source_text(request: GenerationRequest) -> str:
    if not request.lesson_id and not request.params.get("topic_id"):
        raise GenerationError("Cần chủ đề hoặc bài học để tạo câu luyện tập.")
    return await quiz_source_text(as_quiz_request(request))


async def run(ctx: JobContext) -> dict[str, Any]:
    request = as_quiz_request(GenerationRequest(ctx.job["kind"], ctx.job["course_id"], ctx.job["lesson_id"], None, ctx.params, ctx.job["requested_by"]))
    plan, slots = await build_plan(request)
    chunks = await gather_sources(request.course_id, plan.lesson_ids, plan.topic_names)
    await ctx.progress(20)
    outcome = await generate_questions(ctx, course_id=request.course_id, slots=slots, chunks=chunks)
    if len(outcome.questions) < 3:
        raise GenerationError("AI chưa soạn đủ câu luyện tập hợp lệ cho chủ đề này, vui lòng thử lại sau.")
    return {"questions": outcome.questions, "rejected": outcome.rejected, "topic_id": ctx.params.get("topic_id")}


SPEC = register(GeneratorSpec(
    kind="PRACTICE_SET",
    version="practice-v1",
    audience="staff",
    feature="GEN_PRACTICE",
    needs_lesson=False,
    source_text=source_text,
    run=run,
    params_model=PracticeSetParams,
))
