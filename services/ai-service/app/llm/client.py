"""Client LLM theo chuẩn OpenAI-compatible, đổi model chỉ bằng cấu hình.

- Provider: proxy Gemini CLI (PROXY_API_KEY) -> Gemini trực tiếp (GEMINI_API_KEY, dự phòng).
- Model theo vai trò: `chat` (AI Tutor, tóm tắt, sinh câu hỏi) và `fast` (tác vụ phụ), cộng danh sách
  LLM_MODEL_FALLBACKS thử lần lượt khi model bị lỗi, hết lượt hoặc bị gỡ khỏi proxy.
- Sửa services/ai-service/.env (hoặc chạy `npm run ai:model -- <model>`) là request kế tiếp dùng model
  mới ngay, không cần khởi động lại service.
- Retry 429 / 5xx / timeout với backoff; circuit breaker tạm bỏ qua provider lỗi liên tiếp.
- Không bao giờ gửi họ tên, email, MSSV của sinh viên lên LLM (proxy là dịch vụ bên thứ ba).
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections import deque
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from typing import Any

from openai import APIConnectionError, APIStatusError, APITimeoutError, AsyncOpenAI

from ..config import LLMRole, Settings, env_signature, normalize_openai_base_url

log = logging.getLogger(__name__)

RETRY_DELAYS = (1.0, 2.0)
BREAKER_FAILURES = 5
BREAKER_WINDOW_S = 60
BREAKER_COOLDOWN_S = 120


class LLMUnavailableError(RuntimeError):
    """Mọi provider / model đều lỗi hoặc chưa cấu hình."""


@dataclass
class Provider:
    name: str
    client: Any  # AsyncOpenAI (hoặc bản giả khi test)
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
class StreamInfo:
    """Thông tin của lượt stream, điền dần trong lúc nhận token."""

    model: str = ""
    provider: str = ""
    fallback_used: bool = False
    finish_reason: str | None = None
    usage: dict[str, int] | None = None
    started_at: float = 0.0
    first_token_ms: int | None = None


@dataclass
class ChatResult:
    content: str
    model: str
    provider: str
    latency_ms: int
    usage: dict[str, int] | None
    finish_reason: str | None = None
    fallback_used: bool = False

    @property
    def truncated(self) -> bool:
        """Bị cắt vì hết max_tokens (model thinking tính cả phần suy nghĩ vào max_tokens)."""
        return self.finish_reason == "length"


def _status(exc: Exception) -> int | None:
    return exc.status_code if isinstance(exc, APIStatusError) else None


def _message(exc: Exception) -> str:
    return str(exc).lower()


def is_model_error(exc: Exception) -> bool:
    """Model không tồn tại / không được phép: chuyển sang model dự phòng."""
    status = _status(exc)
    return status == 404 or (status in {400, 403} and "model" in _message(exc) and "reasoning" not in _message(exc))


def is_reasoning_unsupported(exc: Exception) -> bool:
    return _status(exc) == 400 and ("reasoning" in _message(exc) or "thinking" in _message(exc))


def is_auth_error(exc: Exception) -> bool:
    return _status(exc) in {401, 403} and not is_model_error(exc)


def is_retryable(exc: Exception) -> bool:
    if isinstance(exc, (APITimeoutError, APIConnectionError)):
        return True
    status = _status(exc)
    return status is not None and (status == 429 or status >= 500)


class LLMClient:
    def __init__(self, settings: Settings | None = None, providers: list[Provider] | None = None) -> None:
        self.settings = settings or effective_settings()
        if providers is not None:
            self.providers = providers
            return
        s = self.settings
        self.providers = []
        proxy_url = normalize_openai_base_url(s.llm_base_url)
        gemini_url = normalize_openai_base_url(s.gemini_base_url)
        if s.proxy_api_key and proxy_url:
            self.providers.append(Provider("proxy", AsyncOpenAI(base_url=proxy_url, api_key=s.proxy_api_key, timeout=s.llm_timeout_seconds, max_retries=0)))
        if s.gemini_api_key and gemini_url:
            self.providers.append(Provider("gemini", AsyncOpenAI(base_url=gemini_url, api_key=s.gemini_api_key, timeout=s.llm_timeout_seconds, max_retries=0)))

    @property
    def configured(self) -> bool:
        return bool(self.providers) and bool(self.settings.models_for("chat"))

    def status(self) -> dict[str, Any]:
        s = self.settings
        return {
            "configured": self.configured,
            "providers": [{"name": p.name, "available": p.available()} for p in self.providers],
            "models": {"chat": s.models_for("chat"), "fast": s.models_for("fast")},
            "reasoning": {"chat": s.reasoning_for("chat"), "fast": s.reasoning_for("fast")},
            "base_urls": {
                "proxy": normalize_openai_base_url(s.llm_base_url),
                "gemini": normalize_openai_base_url(s.gemini_base_url),
            },
            "timeout_seconds": s.llm_timeout_seconds,
        }

    async def chat(
        self,
        messages: list[dict[str, str]],
        *,
        role: LLMRole = "chat",
        model: str | None = None,
        temperature: float = 0.2,
        max_tokens: int | None = None,
        json_mode: bool = False,
    ) -> ChatResult:
        models = [model] if model else self.settings.models_for(role)
        if not self.providers or not models:
            raise LLMUnavailableError("Chưa cấu hình LLM: điền PROXY_API_KEY và LLM_MODEL_CHAT trong services/ai-service/.env.")
        reasoning = self.settings.reasoning_for(role)

        last_error: Exception | None = None
        for provider in self.providers:
            if not provider.available():
                continue
            for index, name in enumerate(models):
                use_reasoning = reasoning
                attempt = 0
                while True:
                    started = time.perf_counter()
                    try:
                        kwargs: dict[str, Any] = {"model": name, "messages": messages, "temperature": temperature}
                        if max_tokens:
                            kwargs["max_tokens"] = max_tokens
                        if json_mode:
                            kwargs["response_format"] = {"type": "json_object"}
                        if use_reasoning:
                            kwargs["reasoning_effort"] = use_reasoning
                        response = await provider.client.chat.completions.create(**kwargs)
                        provider.record_success()
                        choice = response.choices[0]
                        result = ChatResult(
                            content=choice.message.content or "",
                            model=response.model or name,
                            provider=provider.name,
                            latency_ms=int((time.perf_counter() - started) * 1000),
                            usage=response.usage.model_dump() if response.usage else None,
                            finish_reason=choice.finish_reason,
                            fallback_used=index > 0 or provider is not self.providers[0],
                        )
                        if result.truncated:
                            log.warning("LLM %s/%s bị cắt do max_tokens=%s (model thinking tính cả phần suy nghĩ)", provider.name, name, max_tokens)
                        return result
                    except Exception as exc:  # noqa: BLE001 - phân loại bên dưới
                        last_error = exc
                        if use_reasoning and is_reasoning_unsupported(exc):
                            log.info("Model %s không nhận reasoning_effort, gọi lại không có tham số này", name)
                            use_reasoning = None
                            continue
                        if is_model_error(exc):
                            log.warning("Model %s không dùng được trên %s (%s), thử model dự phòng", name, provider.name, exc)
                            break
                        if is_auth_error(exc):
                            provider.record_failure()
                            log.warning("LLM %s từ chối xác thực: %s", provider.name, exc)
                            break
                        if is_retryable(exc) and attempt < len(RETRY_DELAYS):
                            await asyncio.sleep(RETRY_DELAYS[attempt])
                            attempt += 1
                            continue
                        provider.record_failure()
                        log.warning("LLM %s/%s lỗi: %s", provider.name, name, exc)
                        break
                if last_error is not None and is_auth_error(last_error):
                    break  # key sai: không thử model khác trên provider này
        raise LLMUnavailableError(f"Không gọi được LLM: {last_error}")

    async def stream_chat(
        self,
        messages: list[dict[str, str]],
        info: StreamInfo,
        *,
        role: LLMRole = "chat",
        temperature: float = 0.2,
        max_tokens: int | None = None,
    ) -> AsyncIterator[str]:
        """Stream từng đoạn văn bản. Chuyển model / provider dự phòng chỉ khi CHƯA nhận token nào;
        lỗi giữa chừng được ném ra để bên gọi lưu phần đã nhận và báo lỗi cho người dùng."""
        models = self.settings.models_for(role)
        if not self.providers or not models:
            raise LLMUnavailableError("Chưa cấu hình LLM: điền PROXY_API_KEY và LLM_MODEL_CHAT trong services/ai-service/.env.")
        reasoning = self.settings.reasoning_for(role)
        info.started_at = time.perf_counter()
        last_error: Exception | None = None
        for provider in self.providers:
            if not provider.available():
                continue
            for index, name in enumerate(models):
                use_reasoning = reasoning
                attempt = 0
                while True:
                    received = False
                    try:
                        kwargs: dict[str, Any] = {"model": name, "messages": messages, "temperature": temperature, "stream": True}
                        if max_tokens:
                            kwargs["max_tokens"] = max_tokens
                        if use_reasoning:
                            kwargs["reasoning_effort"] = use_reasoning
                        stream = await provider.client.chat.completions.create(**kwargs)
                        info.model, info.provider = name, provider.name
                        info.fallback_used = index > 0 or provider is not self.providers[0]
                        async for chunk in stream:
                            if getattr(chunk, "usage", None):
                                info.usage = chunk.usage.model_dump()
                            if not chunk.choices:
                                continue
                            choice = chunk.choices[0]
                            if choice.finish_reason:
                                info.finish_reason = choice.finish_reason
                            text = getattr(choice.delta, "content", None)
                            if text:
                                if not received:
                                    info.first_token_ms = int((time.perf_counter() - info.started_at) * 1000)
                                received = True
                                yield text
                        provider.record_success()
                        return
                    except Exception as exc:  # noqa: BLE001
                        if received:
                            provider.record_failure()
                            raise
                        last_error = exc
                        if use_reasoning and is_reasoning_unsupported(exc):
                            use_reasoning = None
                            continue
                        if is_model_error(exc):
                            log.warning("Model %s không dùng được trên %s (%s), thử model dự phòng", name, provider.name, exc)
                            break
                        if is_auth_error(exc):
                            provider.record_failure()
                            break
                        if is_retryable(exc) and attempt < len(RETRY_DELAYS):
                            await asyncio.sleep(RETRY_DELAYS[attempt])
                            attempt += 1
                            continue
                        provider.record_failure()
                        log.warning("LLM stream %s/%s lỗi: %s", provider.name, name, exc)
                        break
                if last_error is not None and is_auth_error(last_error):
                    break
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
_signature: tuple | None = None
_runtime_overrides: dict[str, Any] = {}
_override_env_signature: tuple | None = None

LLM_OVERRIDE_FIELDS = (
    "llm_base_url",
    "proxy_api_key",
    "gemini_base_url",
    "gemini_api_key",
    "llm_model_chat",
    "llm_model_fast",
    "llm_model_fallbacks",
    "llm_reasoning_chat",
    "llm_reasoning_fast",
    "llm_timeout_seconds",
)


def get_runtime_overrides() -> dict[str, Any]:
    return dict(_runtime_overrides)


def set_runtime_overrides(overrides: dict[str, Any] | None) -> None:
    """Áp dụng cấu hình LLM động từ Admin (và làm mới client ngay lập tức)."""
    global _client, _signature, _runtime_overrides, _override_env_signature
    cleaned: dict[str, Any] = {}
    if overrides:
        for key in LLM_OVERRIDE_FIELDS:
            if key in overrides and overrides[key] is not None:
                cleaned[key] = overrides[key]
    _runtime_overrides = cleaned
    _override_env_signature = env_signature()
    _client = None
    _signature = None


def effective_settings(base: Settings | None = None, overrides: dict[str, Any] | None = None) -> Settings:
    """Tạo đối tượng Settings đã gộp cấu hình động từ Admin (hoặc bản nháp khi test)."""
    s = base or Settings()  # type: ignore[call-arg]
    active = overrides if overrides is not None else _runtime_overrides
    if not active:
        return s
    updates: dict[str, Any] = {}
    for key in LLM_OVERRIDE_FIELDS:
        if key not in active or active[key] is None:
            continue
        val = active[key]
        if key in {"llm_base_url", "gemini_base_url"} and isinstance(val, str):
            val = normalize_openai_base_url(val)
        updates[key] = val
    return s.model_copy(update=updates)


def llm() -> LLMClient:
    """Client dùng chung; tự tạo lại khi file .env thay đổi hoặc Admin cập nhật cấu hình trên giao diện."""
    global _client, _signature
    signature = env_signature()
    if _client is None or signature != _signature:
        _client = LLMClient()
        if _signature is not None:
            status = _client.status()
            log.info("Đã nạp lại cấu hình LLM: chat=%s fast=%s", status["models"]["chat"], status["models"]["fast"])
        _signature = signature
    return _client
