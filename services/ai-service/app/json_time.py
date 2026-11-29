"""Mốc thời gian trả cho client luôn kèm múi giờ UTC.

Cột timestamp của Prisma lưu UTC không kèm múi giờ, nên JSON ra "2026-11-29T10:31:00" và client (Hermes / trình duyệt)
hiểu là giờ địa phương: trên điện thoại UTC+7 tác vụ AI trông như đã tạo từ 7 tiếng trước, app ngừng hỏi lại tiến độ và
kẹt ở "Đang xếp hàng…". Route khai báo `-> dict` được pydantic tự chuyển JSON (không qua `jsonable_encoder`), nên phải
gắn múi giờ ngay trên dữ liệu trả về thay vì vá bộ mã hóa. Mọi datetime không có múi giờ ở service này đều là UTC.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any


def as_utc(value: Any) -> Any:
    """datetime không múi giờ -> datetime UTC có múi giờ; giá trị khác giữ nguyên."""
    if isinstance(value, datetime) and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def utc_fields(data: dict[str, Any], *keys: str) -> dict[str, Any]:
    for key in keys:
        if key in data:
            data[key] = as_utc(data[key])
    return data
