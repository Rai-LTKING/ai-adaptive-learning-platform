"""SUMMARY: tóm tắt bài học bằng AI (map-reduce trên nội dung bài + tài liệu đính kèm).

Kết quả là bản nháp; giảng viên sửa rồi Duyệt thì mới ghi vào Lessons.summary (summary_source = AI,
summary_source_hash = dấu vân tay nguồn lúc tạo, để biết khi nào tóm tắt đã cũ).
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text

from ...db import transaction
from ...deps.auth import CurrentUser
from ..jobs import JobContext
from ..registry import GeneratorSpec, register
from ..structured import GenerationError, generate_json
from .common import SYSTEM_PROMPT, condensed_source, lesson_fingerprint, require_source

LENGTH_GUIDE = {
    "short": "1 đoạn mở đầu 2 câu và 3 gạch đầu dòng ý chính",
    "medium": "1 đoạn mở đầu 2–3 câu và 4–6 gạch đầu dòng ý chính",
    "long": "1 đoạn mở đầu 3–4 câu và 6–9 gạch đầu dòng ý chính, có ví dụ ngắn khi cần",
}


class SummaryParams(BaseModel):
    length: Literal["short", "medium", "long"] = "medium"


class KeyTerm(BaseModel):
    term: str = Field(min_length=1, max_length=120)
    definition: str = Field(min_length=3, max_length=400)


class SummaryDraft(BaseModel):
    summary: str = Field(min_length=40, max_length=4000)
    key_terms: list[KeyTerm] = Field(default_factory=list, max_length=10)
    sources: list[Annotated[str, Field(max_length=200)]] = Field(default_factory=list, max_length=15)


class SummaryApproval(BaseModel):
    """Nội dung giảng viên gửi khi duyệt (đã sửa)."""

    model_config = ConfigDict(extra="allow")
    summary: str = Field(min_length=10, max_length=5000)
    key_terms: list[KeyTerm] = Field(default_factory=list, max_length=20)
    sources: list[str] = Field(default_factory=list, max_length=30)


async def run(ctx: JobContext) -> dict[str, Any]:
    source = await require_source(ctx)
    body, truncated = await condensed_source(ctx, source, purpose="tóm tắt bài học cho sinh viên")
    await ctx.progress(75)
    length = ctx.params.get("length", "medium")
    draft = await generate_json(
        [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": (
                f"Viết tóm tắt bài học “{source.title}” cho sinh viên đọc trước khi học / ôn tập: {LENGTH_GUIDE[length]}. "
                "Viết bằng Markdown đơn giản (đoạn văn và gạch đầu dòng '- ', được dùng **in đậm** cho thuật ngữ), không dùng tiêu đề #. "
                "Nêu mục tiêu, khái niệm cốt lõi và điểm sinh viên hay nhầm nếu tài liệu có đề cập.\n"
                "`key_terms`: tối đa 8 thuật ngữ quan trọng kèm định nghĩa 1 câu. `sources`: các nhãn nguồn đã dùng (ví dụ “slide.pdf, trang 3”).\n"
                'Cấu trúc: {"summary": "...", "key_terms": [{"term": "...", "definition": "..."}], "sources": ["..."]}\n\n'
                f"NỘI DUNG BÀI HỌC:\n{body}"
            )},
        ],
        SummaryDraft,
        feature=ctx.spec.feature,
        user_id=ctx.job["requested_by"],
        course_id=ctx.job["course_id"],
        stats=ctx.stats,
        max_tokens=6000,
    )
    return {**draft.model_dump(), "source_fingerprint": source.fingerprint(), "source_chars": source.char_count, "truncated": truncated}


async def approve(job: dict[str, Any], content: dict[str, Any], user: CurrentUser) -> dict[str, Any]:
    fingerprint = (job.get("content") or {}).get("source_fingerprint")
    summary = content["summary"].strip()
    async with transaction() as conn:
        updated = await conn.execute(
            text(
                """
                UPDATE lessons SET summary = :summary, summary_source = 'AI', summary_updated_at = :now, summary_source_hash = :hash
                WHERE id = :id
                """
            ),
            {"summary": summary, "now": datetime.now(timezone.utc).replace(tzinfo=None), "hash": fingerprint, "id": job["lesson_id"]},
        )
        if updated.rowcount == 0:
            raise GenerationError("Bài học không còn tồn tại.")
    return {**content, "summary": summary, "source_fingerprint": fingerprint}


SPEC = register(GeneratorSpec(
    kind="SUMMARY",
    version="summary-v1",
    audience="staff",
    feature="GEN_SUMMARY",
    needs_lesson=True,
    source_text=lesson_fingerprint,
    run=run,
    params_model=SummaryParams,
    content_model=SummaryApproval,
    approve=approve,
))
