"""NOTES: ghi chú học tập cho sinh viên (khái niệm chính, định nghĩa, ví dụ).

Sinh khi có sinh viên yêu cầu lần đầu và dùng chung cho cả khóa (cache theo nội dung bài). Gắn nhãn "AI tạo";
giảng viên có thể sửa + duyệt hoặc ẩn.
"""

from __future__ import annotations

from typing import Annotated, Any

from pydantic import BaseModel, Field

from ..jobs import JobContext
from ..registry import GeneratorSpec, register
from ..structured import generate_json
from .common import SYSTEM_PROMPT, condensed_source, lesson_fingerprint, require_source


class Concept(BaseModel):
    term: str = Field(min_length=1, max_length=120)
    definition: str = Field(min_length=3, max_length=700)
    example: str | None = Field(default=None, max_length=700)
    source: str | None = Field(default=None, max_length=200)


class NotesContent(BaseModel):
    concepts: list[Concept] = Field(min_length=2, max_length=15)
    takeaways: list[Annotated[str, Field(min_length=3, max_length=400)]] = Field(min_length=2, max_length=10)


async def run(ctx: JobContext) -> dict[str, Any]:
    source = await require_source(ctx)
    body, truncated = await condensed_source(ctx, source, purpose="ghi chú học tập (khái niệm, định nghĩa, ví dụ)")
    await ctx.progress(75)
    notes = await generate_json(
        [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": (
                f"Lập ghi chú học tập cho bài “{source.title}”.\n"
                "`concepts`: 4–10 khái niệm chính theo thứ tự trong bài; mỗi khái niệm có định nghĩa ngắn gọn, dễ hiểu, `example` là ví dụ cụ thể "
                "lấy từ tài liệu (hoặc null nếu tài liệu không có), `source` là nhãn nguồn.\n"
                "`takeaways`: 3–6 điều cần nhớ nhất sau bài học.\n"
                'Cấu trúc: {"concepts": [{"term": "...", "definition": "...", "example": "...", "source": "..."}], "takeaways": ["..."]}\n\n'
                f"NỘI DUNG BÀI HỌC:\n{body}"
            )},
        ],
        NotesContent,
        feature=ctx.spec.feature,
        user_id=ctx.job["requested_by"],
        course_id=ctx.job["course_id"],
        stats=ctx.stats,
        max_tokens=6000,
    )
    return {**notes.model_dump(), "truncated": truncated}


SPEC = register(GeneratorSpec(
    kind="NOTES",
    version="notes-v1",
    audience="course",
    feature="GEN_NOTES",
    needs_lesson=True,
    source_text=lesson_fingerprint,
    run=run,
    content_model=NotesContent,
))
