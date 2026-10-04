"""Trạng thái dùng chung trong tiến trình (model embedding đã sẵn sàng hay chưa)."""

from __future__ import annotations

import asyncio


class ModelState:
    """Model embedding tải lần đầu có thể mất vài phút: không chặn service khởi động."""

    status = "loading"
    error: str | None = None
    ready = asyncio.Event()
