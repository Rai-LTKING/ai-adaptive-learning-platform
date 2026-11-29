"""Mốc thời gian trong JSON luôn kèm múi giờ.

Cột timestamp của Prisma lưu UTC không kèm múi giờ, nên `isoformat()` mặc định ra "2026-11-29T10:31:00" và client
(Hermes / trình duyệt) hiểu là giờ địa phương: trên điện thoại UTC+7 tác vụ AI trông như đã tạo từ 7 tiếng trước,
app ngừng hỏi lại tiến độ và kẹt ở "Đang xếp hàng…". Mọi datetime không có múi giờ ở service này đều là UTC.
"""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import encoders


def iso_utc(value: datetime) -> str:
    return (value if value.tzinfo else value.replace(tzinfo=timezone.utc)).isoformat()


def install() -> None:
    encoders.ENCODERS_BY_TYPE[datetime] = iso_utc
