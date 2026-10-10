"""Gọi LLM lấy kết quả có cấu trúc: JSON mode + kiểm tra bằng pydantic, sai định dạng thì cho sửa đúng 1 lần.

Mỗi lần gọi LLM được ghi vào AI_Usage_Logs (feature = GEN_<KIND>) để Admin thống kê token, độ trễ, tỷ lệ lỗi.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from typing import TypeVar

from pydantic import BaseModel, ValidationError

from ..config import LLMRole
from ..llm.client import ChatResult, LLMUnavailableError, llm
from ..usage import log_usage

T = TypeVar("T", bound=BaseModel)

_FENCE = re.compile(r"^\s*```(?:json)?\s*(.*?)\s*```\s*$", re.DOTALL)


class GenerationError(RuntimeError):
    """Lỗi có thông báo hiển thị được cho người dùng (tiếng Việt)."""


@dataclass
class CallStats:
    """Cộng dồn qua các lần gọi LLM của một tác vụ."""

    calls: int = 0
    prompt_tokens: int = 0
    completion_tokens: int = 0
    models: list[str] = field(default_factory=list)

    def add(self, result: ChatResult) -> None:
        self.calls += 1
        self.prompt_tokens += int((result.usage or {}).get("prompt_tokens") or 0)
        self.completion_tokens += int((result.usage or {}).get("completion_tokens") or 0)
        if result.model not in self.models:
            self.models.append(result.model)


def parse_json(raw: str) -> object:
    """JSON từ LLM; chấp nhận cả trường hợp model vẫn bọc trong ```json ... ```."""
    text = raw.strip()
    match = _FENCE.match(text)
    if match:
        text = match.group(1)
    if not text.startswith(("{", "[")):
        start = min((i for i in (text.find("{"), text.find("[")) if i >= 0), default=-1)
        if start >= 0:
            text = text[start:]
    return json.loads(text)


def validation_feedback(error: Exception) -> str:
    if isinstance(error, ValidationError):
        lines = [f"- {'.'.join(str(p) for p in item['loc']) or 'gốc'}: {item['msg']}" for item in error.errors()[:8]]
        return "\n".join(lines)
    return f"- JSON không đọc được: {error}"


async def generate_json(
    messages: list[dict[str, str]],
    schema: type[T],
    *,
    feature: str,
    user_id: str | None,
    course_id: str | None,
    stats: CallStats | None = None,
    role: LLMRole = "chat",
    temperature: float = 0.3,
    max_tokens: int = 8000,
) -> T:
    """Gọi LLM (JSON mode) và trả về đối tượng đã kiểm tra. Sai định dạng: gửi lại kèm danh sách lỗi đúng 1 lần."""
    conversation = list(messages)
    last_error: Exception | None = None
    for attempt in range(2):
        try:
            result = await llm().chat(conversation, role=role, temperature=temperature, max_tokens=max_tokens, json_mode=True)
        except LLMUnavailableError as exc:
            await log_usage(feature, "ERROR", user_id=user_id, course_id=course_id, error=str(exc))
            raise GenerationError("Dịch vụ AI tạm thời không phản hồi, vui lòng thử lại sau ít phút.") from exc
        if stats is not None:
            stats.add(result)
        try:
            if result.truncated:
                raise ValueError("kết quả bị cắt vì quá dài")
            value = schema.model_validate(parse_json(result.content))
            await log_usage(feature, "OK", user_id=user_id, course_id=course_id, provider=result.provider, model=result.model,
                            usage=result.usage, latency_ms=result.latency_ms)
            return value
        except (ValueError, ValidationError) as exc:  # json.JSONDecodeError là ValueError
            last_error = exc
            await log_usage(feature, "INVALID", user_id=user_id, course_id=course_id, provider=result.provider, model=result.model,
                            usage=result.usage, latency_ms=result.latency_ms, error=validation_feedback(exc))
            if attempt == 0:
                conversation = conversation + [
                    {"role": "assistant", "content": result.content[:6000]},
                    {"role": "user", "content": "Kết quả trên chưa đúng định dạng yêu cầu:\n" + validation_feedback(exc)
                     + "\nHãy trả lại DUY NHẤT một đối tượng JSON hợp lệ đúng cấu trúc đã mô tả, ngắn gọn hơn nếu bị cắt."},
                ]
    raise GenerationError(f"AI trả về kết quả sai định dạng sau 2 lần thử ({validation_feedback(last_error)[:200]}).")
