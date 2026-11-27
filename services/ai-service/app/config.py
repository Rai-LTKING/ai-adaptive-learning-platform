"""Cấu hình ai-service.

Thứ tự đọc (sau đè trước): .env ở thư mục gốc monorepo (hạ tầng dùng chung với các service Node:
DATABASE_URL, JWT_SECRET, RABBITMQ_URL, ...) -> services/ai-service/.env (key LLM, model, embedding)
-> biến môi trường thật của tiến trình. Dòng để trống bị bỏ qua, không đè lên giá trị đã có.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICE_DIR = Path(__file__).resolve().parents[1]
# Trong monorepo: services/ai-service -> thư mục gốc. Trong container (/app) không có thư mục cha đó:
# chỉ đọc .env của chính service, cấu hình còn lại lấy từ biến môi trường.
ROOT_DIR = SERVICE_DIR.parents[1] if len(SERVICE_DIR.parents) > 1 else SERVICE_DIR
ENV_FILES = tuple(dict.fromkeys((ROOT_DIR / ".env", SERVICE_DIR / ".env")))
SERVICE_ENV_FILE = SERVICE_DIR / ".env"

LLMRole = Literal["chat", "fast"]
REASONING_LEVELS = ("none", "low", "medium", "high")


def env_signature() -> tuple[tuple[str, int], ...]:
    """Dấu vết (thời điểm sửa) các file .env: đổi khi người dùng sửa cấu hình."""
    return tuple((str(path), path.stat().st_mtime_ns) for path in ENV_FILES if path.exists())


def split_list(value: str) -> list[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


def normalize_openai_base_url(url: str) -> str:
    """Chuẩn hóa base_url OpenAI-compatible: tự thêm /v1 nếu chỉ nhập origin gốc (vd. https://gcli.ggchan.dev)."""
    cleaned = (url or "").strip()
    if not cleaned:
        return ""
    parts = urlsplit(cleaned)
    if parts.scheme in {"http", "https"} and parts.netloc and parts.path.rstrip("/") == "":
        return urlunsplit((parts.scheme, parts.netloc, "/v1", parts.query, parts.fragment))
    if cleaned.endswith("/openai/"):
        return cleaned
    return cleaned.rstrip("/")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=tuple(str(path) for path in ENV_FILES),
        env_file_encoding="utf-8",
        env_ignore_empty=True,
        extra="ignore",
    )

    ai_service_port: int = 8000
    database_url: str
    jwt_secret: str
    internal_service_token: str = ""

    rabbitmq_url: str = "amqp://guest:guest@localhost:5672"
    # Cùng Redis mà collab-service đang lắng nghe kênh collab:sync.
    collab_sync_redis_url: str = Field(default="redis://localhost:6379")
    qdrant_url: str = "http://localhost:6333"
    qdrant_api_key: str = ""
    qdrant_collection: str = "lms_chunks"

    # LLM: ưu tiên proxy Gemini CLI (OpenAI-compatible), dự phòng Gemini trực tiếp.
    llm_base_url: str = "https://gcli.ggchan.dev/v1"
    proxy_api_key: str = ""
    gemini_base_url: str = "https://generativelanguage.googleapis.com/v1beta/openai/"
    gemini_api_key: str = ""
    # Model chính (AI Tutor, tóm tắt, sinh câu hỏi) và model cho tác vụ phụ (trống = dùng model chính).
    llm_model_chat: str = ""
    llm_model_fast: str = ""
    # Model dự phòng, cách nhau dấu phẩy: thử lần lượt khi model chính lỗi / hết lượt / bị gỡ khỏi proxy.
    llm_model_fallbacks: str = ""
    # Mức "suy nghĩ" của model thinking: none | low | medium | high; trống = mặc định của model.
    # Lưu ý: với model thinking, max_tokens tính cả phần suy nghĩ ẩn.
    llm_reasoning_chat: str = ""
    llm_reasoning_fast: str = ""
    llm_timeout_seconds: float = 60

    # Embedding chạy local (không phụ thuộc proxy, không tốn lượt gọi API).
    embedding_model: str = "intfloat/multilingual-e5-large"
    sparse_model: str = "Qdrant/bm25"
    embedding_cache_dir: str | None = None
    embedding_batch_size: int = 16

    # Ngưỡng "có nguồn liên quan" của RAG (hiệu chỉnh bằng `python -m eval.eval_retrieval`).
    rag_min_dense: float = 0.78
    rag_strong_dense: float = 0.805
    rag_min_bm25: float = 9.0
    rag_tail_gap: float = 0.03

    # AI Tutor
    tutor_daily_limit: int = 50          # câu hỏi / sinh viên / ngày (giờ Việt Nam)
    tutor_rate_per_10min: int = 20
    tutor_max_question_chars: int = 2000
    tutor_history_turns: int = 6
    tutor_context_chunks: int = 6
    tutor_hint_similarity: float = 0.895  # câu hỏi gần như đề bài tập chưa tới hạn -> chỉ gợi ý
    tutor_hint_min_terms: int = 8

    # Adaptive Learning
    adaptive_debounce_seconds: float = 30.0   # gom sự kiện của cùng sinh viên × khóa trước khi tính lại

    # Sinh nội dung AI (tuần 12): số tác vụ chạy đồng thời và lượt tạo mới / sinh viên / ngày (dùng lại cache không tính)
    generate_concurrency: int = 2
    generate_daily_limit: int = 20
    flashcard_reminder_hour: int = 19  # giờ Việt Nam gửi nhắc ôn thẻ (1 lần / ngày / sinh viên)
    quiz_dedupe_similarity: float = 0.92  # câu AI sinh giống câu đã có hơn ngưỡng này (cosine e5) thì bị loại

    # Giới hạn xử lý tài liệu
    ingest_max_file_mb: int = 30
    ingest_max_pages: int = 300
    chunk_size: int = 1000
    chunk_overlap: int = 150

    def models_for(self, role: LLMRole) -> list[str]:
        """Model chính của vai trò + các model dự phòng (bỏ trùng, giữ thứ tự)."""
        primary = (self.llm_model_fast or self.llm_model_chat) if role == "fast" else self.llm_model_chat
        ordered = [primary, *split_list(self.llm_model_fallbacks)] if primary else split_list(self.llm_model_fallbacks)
        return list(dict.fromkeys(model for model in ordered if model))

    def reasoning_for(self, role: LLMRole) -> str | None:
        value = (self.llm_reasoning_fast if role == "fast" else self.llm_reasoning_chat).strip().lower()
        return value if value in REASONING_LEVELS else None

    @property
    def async_database_url(self) -> str:
        """URL kiểu Prisma (postgresql://...?schema=public) -> SQLAlchemy + asyncpg."""
        parts = urlsplit(self.database_url)
        query = [(k, v) for k, v in parse_qsl(parts.query) if k not in {"schema", "connection_limit", "pgbouncer"}]
        scheme = "postgresql+asyncpg"
        return urlunsplit((scheme, parts.netloc, parts.path, urlencode(query), parts.fragment))


@lru_cache
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]
