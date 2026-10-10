"""Phần dùng chung cho các loại nội dung sinh từ một bài học: tải nguồn và bước "map" của map-reduce."""

from __future__ import annotations

import asyncio

from pydantic import BaseModel, Field

from ..jobs import GenerationRequest, JobContext
from ..source import LessonSource, batches, load_lesson_source, render
from ..structured import GenerationError, generate_json

SINGLE_PASS_CHARS = 24_000  # bài + tài liệu ngắn: gửi một lần
MAP_CHARS = 16_000  # mỗi nhóm ở bước map
MAX_GROUPS = 12  # ~190k ký tự; phần sau bị bỏ qua (ghi chú trong kết quả)
MAP_CONCURRENCY = 3

SYSTEM_PROMPT = (
    "Bạn là trợ giảng đại học, viết tiếng Việt chuẩn, chính xác về chuyên môn. Chỉ dùng thông tin có trong tài liệu được cung cấp, "
    "không bịa thêm. Không dùng LaTeX hay ký hiệu $...$: viết công thức bằng ký tự thường (ví dụ X → Y, a² + b²). "
    "Trả lời DUY NHẤT bằng một đối tượng JSON đúng cấu trúc yêu cầu."
)


class MapPoint(BaseModel):
    text: str = Field(min_length=3, max_length=600)
    source: str | None = Field(default=None, max_length=200)


class MapResult(BaseModel):
    points: list[MapPoint] = Field(min_length=1, max_length=20)


async def lesson_fingerprint(request: GenerationRequest) -> str:
    source = await load_lesson_source(request.lesson_id or "")
    if source is None or not source.segments:
        raise GenerationError("Bài học chưa có nội dung hoặc tài liệu đã xử lý để AI đọc.")
    return source.fingerprint()


async def require_source(ctx: JobContext) -> LessonSource:
    source = await load_lesson_source(ctx.job["lesson_id"])
    if source is None or not source.segments:
        raise GenerationError("Bài học chưa có nội dung hoặc tài liệu đã xử lý để AI đọc.")
    return source


async def condensed_source(ctx: JobContext, source: LessonSource, *, purpose: str, start: int = 10, end: int = 70) -> tuple[str, bool]:
    """Văn bản đưa vào bước tổng hợp. Nguồn ngắn: dùng nguyên văn. Nguồn dài: mỗi nhóm đoạn được rút thành các ý
    chính kèm nguồn (map), chạy song song tối đa 3 nhóm. Trả về (văn bản, có_bị_cắt_bớt)."""
    if source.char_count <= SINGLE_PASS_CHARS:
        return render(source.segments), False
    groups = batches(source.segments, MAP_CHARS)
    truncated = len(groups) > MAX_GROUPS
    groups = groups[:MAX_GROUPS]
    done = 0
    gate = asyncio.Semaphore(MAP_CONCURRENCY)

    async def map_group(group) -> list[MapPoint]:
        nonlocal done
        async with gate:
            result = await generate_json(
                [
                    {"role": "system", "content": SYSTEM_PROMPT},
                    {"role": "user", "content": (
                        f"Đây là một phần tài liệu của bài học “{source.title}”. Rút ra tối đa 12 ý quan trọng nhất phục vụ việc {purpose}. "
                        "Mỗi ý 1–2 câu, giữ nguyên thuật ngữ, công thức, ví dụ tiêu biểu. Trường `source` ghi đúng nhãn nguồn trong ngoặc vuông "
                        "(ví dụ “slide.pdf, trang 3”).\n"
                        'Cấu trúc: {"points": [{"text": "...", "source": "..."}]}\n\n'
                        f"{render(group)}"
                    )},
                ],
                MapResult,
                feature=ctx.spec.feature,
                user_id=ctx.job["requested_by"],
                course_id=ctx.job["course_id"],
                stats=ctx.stats,
                role="fast",
                max_tokens=4000,
            )
        done += 1
        await ctx.progress(start + (end - start) * done // len(groups))
        return result.points

    results = await asyncio.gather(*(map_group(group) for group in groups))
    lines = [f"- {point.text}" + (f" [Nguồn: {point.source}]" if point.source else "") for points in results for point in points]
    return "\n".join(lines), truncated
