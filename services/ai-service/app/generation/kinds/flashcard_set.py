"""FLASHCARD_SET: bộ thẻ ghi nhớ của một bài, sinh 1 lần và dùng chung cho cả khóa.

Giảng viên có thể sửa rồi duyệt, hoặc ẩn bộ thẻ. Sinh viên bấm "Thêm vào bộ ôn" thì thẻ được copy vào
Flashcards của riêng mình (khóa `source_card_key` chống thêm trùng) và ôn theo SM-2.
"""

from __future__ import annotations

import hashlib
from typing import Any

from pydantic import BaseModel, Field

from ..jobs import JobContext
from ..questions import clean, norm
from ..registry import GeneratorSpec, register
from ..structured import generate_json
from .common import SYSTEM_PROMPT, condensed_source, lesson_fingerprint, require_source


class FlashcardParams(BaseModel):
    count: int = Field(default=12, ge=6, le=20)


class Card(BaseModel):
    front: str = Field(min_length=2, max_length=300)
    back: str = Field(min_length=1, max_length=700)
    source: str | None = Field(default=None, max_length=200)


class CardSet(BaseModel):
    cards: list[Card] = Field(min_length=3, max_length=25)


class ApprovedCard(Card):
    key: str | None = Field(default=None, max_length=64)


class ApprovedSet(BaseModel):
    cards: list[ApprovedCard] = Field(min_length=1, max_length=40)


def card_key(front: str) -> str:
    return hashlib.sha1(norm(front).encode()).hexdigest()[:16]


def finalize(cards: list[Card]) -> list[dict[str, Any]]:
    """Bỏ thẻ trùng mặt trước, gắn khóa ổn định theo nội dung mặt trước."""
    result = []
    seen = set()
    for card in cards:
        key = card_key(card.front)
        if key in seen:
            continue
        seen.add(key)
        result.append({"key": key, "front": clean(card.front), "back": clean(card.back), "source": card.source})
    return result


async def run(ctx: JobContext) -> dict[str, Any]:
    source = await require_source(ctx)
    body, truncated = await condensed_source(ctx, source, purpose="thẻ ghi nhớ (thuật ngữ, định nghĩa, công thức, so sánh)")
    await ctx.progress(75)
    count = FlashcardParams.model_validate(ctx.params).count
    result = await generate_json(
        [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": (
                f"Tạo {count} thẻ ghi nhớ (flashcard) cho bài “{source.title}” để sinh viên tự ôn theo phương pháp lặp lại ngắt quãng.\n"
                "- Mặt trước (`front`): một câu hỏi ngắn hoặc thuật ngữ cần nhớ, rõ ràng, không mơ hồ.\n"
                "- Mặt sau (`back`): câu trả lời ngắn gọn (1–3 câu), có ví dụ nếu cần. Mỗi thẻ chỉ một ý.\n"
                "- Bao phủ các ý quan trọng nhất của bài, không trùng nhau. `source` ghi nhãn nguồn.\n"
                'Cấu trúc: {"cards": [{"front": "...", "back": "...", "source": "..."}]}\n\n'
                f"NỘI DUNG BÀI HỌC:\n{body}"
            )},
        ],
        CardSet,
        feature=ctx.spec.feature,
        user_id=ctx.job["requested_by"],
        course_id=ctx.job["course_id"],
        stats=ctx.stats,
        max_tokens=6000,
    )
    return {"cards": finalize(result.cards), "lesson_title": source.title, "truncated": truncated}


async def approve(job: dict[str, Any], content: dict[str, Any], _user: Any) -> dict[str, Any]:
    """Giảng viên sửa bộ thẻ: thẻ sửa mặt trước có khóa mới (sinh viên thêm lại sẽ nhận thẻ mới)."""
    cards = [Card(front=card["front"], back=card["back"], source=card.get("source")) for card in content["cards"]]
    return {**(job.get("content") or {}), "cards": finalize(cards)}


SPEC = register(GeneratorSpec(
    kind="FLASHCARD_SET",
    version="flashcards-v1",
    audience="course",
    feature="GEN_FLASHCARDS",
    needs_lesson=True,
    source_text=lesson_fingerprint,
    run=run,
    params_model=FlashcardParams,
    content_model=ApprovedSet,
    approve=approve,
))
