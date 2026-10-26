"""Xác thực: cùng JWT HS256 do lms-api cấp, kiểm tra lại tài khoản trong DB như các service Node."""

from __future__ import annotations

import hmac
from dataclasses import dataclass

import jwt
from fastapi import Depends, Header, HTTPException, status
from sqlalchemy import text

from ..config import get_settings
from ..db import connect

SESSION_EXPIRED = "Token không hợp lệ hoặc đã hết hạn."


@dataclass(frozen=True)
class CurrentUser:
    id: str
    role: str
    full_name: str


async def current_user(authorization: str | None = Header(default=None)) -> CurrentUser:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Không có token xác thực. Vui lòng đăng nhập.")
    try:
        payload = jwt.decode(authorization[7:], get_settings().jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_403_FORBIDDEN, SESSION_EXPIRED)
    user_id = payload.get("id")
    # Token có "purpose" (tempToken thiết lập lần đầu của lms-api) không phải phiên đăng nhập.
    if not user_id or payload.get("purpose") is not None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, SESSION_EXPIRED)

    async with connect() as conn:
        row = (await conn.execute(text("SELECT id, role::text AS role, full_name, is_locked FROM users WHERE id = :id"), {"id": user_id})).mappings().first()
    if not row:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Tài khoản không tồn tại hoặc đã bị vô hiệu hóa.")
    if row["is_locked"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Tài khoản của bạn đã bị khóa bởi Quản trị viên hệ thống.")
    return CurrentUser(id=row["id"], role=row["role"], full_name=row["full_name"])


async def can_manage_course(user: CurrentUser, course_id: str) -> bool:
    if user.role == "ADMIN":
        return True
    if user.role != "INSTRUCTOR":
        return False
    async with connect() as conn:
        owner = (await conn.execute(text("SELECT instructor_id FROM courses WHERE id = :id"), {"id": course_id})).scalar()
    return owner == user.id


async def require_internal(x_internal_token: str | None = Header(default=None)) -> None:
    """Lời gọi giữa các service nội bộ (lms-api, analytics-service, script quản trị)."""
    expected = get_settings().internal_service_token
    if not expected or not x_internal_token or not hmac.compare_digest(expected, x_internal_token):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Internal token không hợp lệ.")


CurrentUserDep = Depends(current_user)
