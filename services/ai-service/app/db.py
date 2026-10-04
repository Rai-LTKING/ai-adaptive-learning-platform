"""Truy cập PostgreSQL dùng chung.

Schema do Prisma (packages/database/prisma/schema.prisma) quản lý; ai-service chỉ đọc/ghi bằng SQL.
Lưu ý: `@default(uuid())` và `@updatedAt` của Prisma được sinh ở phía client Prisma, không phải
trong DB — khi INSERT từ Python phải tự truyền `id` (uuid4) và `updated_at`.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine, create_async_engine

from .config import get_settings

_engine: AsyncEngine | None = None


def engine() -> AsyncEngine:
    global _engine
    if _engine is None:
        _engine = create_async_engine(get_settings().async_database_url, pool_size=5, max_overflow=5, pool_pre_ping=True)
    return _engine


@asynccontextmanager
async def connect() -> AsyncIterator[AsyncConnection]:
    async with engine().connect() as conn:
        yield conn


@asynccontextmanager
async def transaction() -> AsyncIterator[AsyncConnection]:
    async with engine().begin() as conn:
        yield conn


async def dispose() -> None:
    global _engine
    if _engine is not None:
        await _engine.dispose()
        _engine = None
