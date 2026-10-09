"""Cấu hình ai-service.

Thứ tự đọc (sau đè trước): .env ở thư mục gốc monorepo (hạ tầng dùng chung với các service Node:
DATABASE_URL, JWT_SECRET, RABBITMQ_URL, ...) -> services/ai-service/.env (key LLM, model, embedding)
-> biến môi trường thật của tiến trình. Dòng để trống bị bỏ qua, không đè lên giá trị đã có.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICE_DIR = Path(__file__).resolve().parents[1]
ROOT_DIR = SERVICE_DIR.parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(str(ROOT_DIR / ".env"), str(SERVICE_DIR / ".env")),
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
    qdrant_collection: str = "lms_chunks"

    # LLM: ưu tiên proxy Gemini CLI (OpenAI-compatible), dự phòng Gemini trực tiếp.
    llm_base_url: str = "https://gcli.ggchan.dev/v1"
    proxy_api_key: str = ""
    gemini_base_url: str = "https://generativelanguage.googleapis.com/v1beta/openai/"
    gemini_api_key: str = ""
    llm_model_chat: str = ""
    llm_model_fast: str = ""
    llm_timeout_seconds: float = 60

    # Embedding chạy local (không phụ thuộc proxy, không tốn lượt gọi API).
    embedding_model: str = "intfloat/multilingual-e5-large"
    sparse_model: str = "Qdrant/bm25"
    embedding_cache_dir: str | None = None
    embedding_batch_size: int = 16

    # Giới hạn xử lý tài liệu
    ingest_max_file_mb: int = 30
    ingest_max_pages: int = 300
    chunk_size: int = 1000
    chunk_overlap: int = 150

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
