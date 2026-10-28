"""Danh sách loại nội dung AI sinh được (SUMMARY, NOTES, QUIZ_DRAFT, QUIZ_BLUEPRINT, FLASHCARD_SET, PRACTICE_SET).

Mỗi loại khai báo ai được yêu cầu / xem, phiên bản prompt (đổi prompt thì đổi `version` để không dùng lại
cache cũ), cách lấy văn bản nguồn để tính hash và hàm chạy.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, Literal

from pydantic import BaseModel

if TYPE_CHECKING:
    from ..deps.auth import CurrentUser
    from .jobs import GenerationRequest, JobContext

# staff: chỉ giảng viên phụ trách / admin (bản nháp chờ duyệt)
# course: mọi thành viên khóa, kết quả dùng chung cho cả khóa
# self: riêng từng sinh viên
Audience = Literal["staff", "course", "self"]


@dataclass(frozen=True)
class GeneratorSpec:
    kind: str
    version: str
    audience: Audience
    feature: str  # AI_Usage_Logs.feature
    needs_lesson: bool
    source_text: Callable[[GenerationRequest], Awaitable[str]]
    run: Callable[[JobContext], Awaitable[dict[str, Any]]]
    params_model: type[BaseModel] | None = None
    content_model: type[BaseModel] | None = None  # kiểm tra nội dung giảng viên sửa trước khi duyệt
    approve: Callable[[dict[str, Any], dict[str, Any], CurrentUser], Awaitable[dict[str, Any]]] | None = None


_SPECS: dict[str, GeneratorSpec] = {}


def register(spec: GeneratorSpec) -> GeneratorSpec:
    _SPECS[spec.kind] = spec
    return spec


def get_spec(kind: str) -> GeneratorSpec | None:
    return _SPECS.get(kind)


def kinds() -> list[str]:
    return sorted(_SPECS)
