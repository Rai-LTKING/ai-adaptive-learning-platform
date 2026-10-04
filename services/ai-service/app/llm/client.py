"""Client LLM theo chuẩn OpenAI-compatible với nhiều provider dự phòng.

Thứ tự: proxy Gemini CLI (PROXY_API_KEY) -> Gemini trực tiếp (GEMINI_API_KEY).
- Retry 429 / 5xx / timeout với backoff 1s, 2s, 4s.
- Circuit breaker: provider lỗi liên tiếp 5 lần trong 1 phút thì tạm bỏ qua 2 phút.
- Không bao giờ gửi họ tên, email, MSSV của sinh viên lên LLM (proxy là dịch vụ bên thứ ba).
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections import deque
from dataclasses import dataclass, field
from typing import Any

from openai import APIConnectionError, APIStatusError, APITimeoutError, AsyncOpenAI

from ..config import get_settings

log = logging.getLogger(__name__)

RETRY_DELAYS = (1.0, 2.0, 4.0)
BREAKER_FAILURES = 5
BREAKER_WINDOW_S = 60
BREAKER_COOLDOWN_S = 120


class LLMUnavailableError(RuntimeError):
    """Mọi provider đều lỗi hoặc chưa cấu hình."""


@dataclass
class Provider:
    name: str
    client: AsyncOpenAI
    failures: deque[float] = field(default_factory=deque)
    open_until: float = 0.0

    def available(self) -> bool:
        return time.monotonic() >= self.open_until

    def record_failure(self) -> None:
        now = time.monotonic()
        self.failures.append(now)
        while self.failures and now - self.failures[0] > BREAKER_WINDOW_S:
            self.failures.popleft()
        if len(self.failures) >= BREAKER_FAILURES:
            self.open_until = now + BREAKER_COOLDOWN_S
            self.failures.clear()
            log.warning("LLM provider %s tạm ngắt %ss do lỗi liên tiếp", self.name, BREAKER_COOLDOWN_S)

    def record_success(self) -> None:
        self.failures.clear()


@dataclass
class ChatResult:
    content: str
    model: str
    provider: str
    latency_ms: int
    usage: dict[str, int] | None


def _retryable(exc: Exception) -> bool:
    if isinstance(exc, (APITimeoutError, APIConnectionError)):
        return True
    if isinstance(exc, APIStatusError):
        return exc.status_code == 429 or exc.status_code >= 500
    return False


class LLMClient:
    def __init__(self) -> None:
        settings = get_settings()
        self.providers: list[Provider] = []
        if settings.proxy_api_key:
            self.providers.append(Provider("proxy", AsyncOpenAI(base_url=settings.llm_base_url, api_key=settings.proxy_api_key, timeout=settings.llm_timeout_seconds, max_retries=0)))
        if settings.gemini_api_key:
            self.providers.append(Provider("gemini", AsyncOpenAI(base_url=settings.gemini_base_url, api_key=settings.gemini_api_key, timeout=settings.llm_timeout_seconds, max_retries=0)))

    @property
    def configured(self) -> bool:
        return bool(self.providers)

    def status(self) -> list[dict[str, Any]]:
        return [{"name": p.name, "available": p.available()} for p in self.providers]

    async def chat(self, messages: list[dict[str, str]], *, model: str | None = None, temperature: float = 0.2, max_tokens: int | None = None, json_mode: bool = False) -> ChatResult:
        settings = get_settings()
        model = model or settings.llm_model_chat
        if not self.providers or not model:
            raise LLMUnavailableError("Chưa cấu hình LLM (PROXY_API_KEY / GEMINI_API_KEY và LLM_MODEL_CHAT trong .env).")

        last_error: Exception | None = None
        for provider in self.providers:
            if not provider.available():
                continue
            for attempt, delay in enumerate((0.0, *RETRY_DELAYS)):
                if delay:
                    await asyncio.sleep(delay)
                started = time.perf_counter()
                try:
                    kwargs: dict[str, Any] = {"model": model, "messages": messages, "temperature": temperature}
                    if max_tokens:
                        kwargs["max_tokens"] = max_tokens
                    if json_mode:
                        kwargs["response_format"] = {"type": "json_object"}
                    response = await provider.client.chat.completions.create(**kwargs)
                    provider.record_success()
                    usage = response.usage.model_dump() if response.usage else None
                    return ChatResult(
                        content=response.choices[0].message.content or "",
                        model=response.model or model,
                        provider=provider.name,
                        latency_ms=int((time.perf_counter() - started) * 1000),
                        usage=usage,
                    )
                except Exception as exc:  # noqa: BLE001 - phân loại bên dưới
                    last_error = exc
                    provider.record_failure()
                    if not _retryable(exc) or not provider.available():
                        log.warning("LLM %s lỗi (không thử lại): %s", provider.name, exc)
                        break
                    log.info("LLM %s lỗi tạm thời (lần %s): %s", provider.name, attempt + 1, exc)
        raise LLMUnavailableError(f"Không gọi được LLM: {last_error}")

    async def list_models(self) -> dict[str, list[str] | str]:
        result: dict[str, list[str] | str] = {}
        for provider in self.providers:
            try:
                models = await provider.client.models.list()
                result[provider.name] = sorted(model.id for model in models.data)
            except Exception as exc:  # noqa: BLE001
                result[provider.name] = f"error: {exc}"
        return result


_client: LLMClient | None = None


def llm() -> LLMClient:
    global _client
    if _client is None:
        _client = LLMClient()
    return _client
