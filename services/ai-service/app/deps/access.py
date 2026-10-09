"""Quyền truy cập khóa học cho chức năng AI (cùng quy tắc với lms-api)."""

from __future__ import annotations

from dataclasses import dataclass

from fastapi import HTTPException, status
from sqlalchemy import text

from ..db import connect
from .auth import CurrentUser

LEARNING_STATUSES = ("ACTIVE", "COMPLETED")


@dataclass(frozen=True)
class CourseInfo:
    id: str
    title: str
    instructor_id: str
    ai_enabled: bool


async def course_info(course_id: str) -> CourseInfo | None:
    async with connect() as conn:
        row = (await conn.execute(text("SELECT id, title, instructor_id, ai_enabled FROM courses WHERE id = :id"), {"id": course_id})).mappings().first()
    return CourseInfo(**row) if row else None


async def course_titles(course_ids: list[str]) -> dict[str, str]:
    if not course_ids:
        return {}
    async with connect() as conn:
        rows = (await conn.execute(text("SELECT id, title FROM courses WHERE id = ANY(:ids)"), {"ids": course_ids})).all()
    return {row.id: row.title for row in rows}


async def is_course_staff(user: CurrentUser, course: CourseInfo) -> bool:
    return user.role == "ADMIN" or (user.role == "INSTRUCTOR" and course.instructor_id == user.id)


async def is_learning(user_id: str, course_id: str) -> bool:
    async with connect() as conn:
        value = (await conn.execute(
            text("SELECT status::text FROM enrollments WHERE user_id = :u AND course_id = :c"), {"u": user_id, "c": course_id},
        )).scalar()
    return value in LEARNING_STATUSES


async def require_course_access(user: CurrentUser, course_id: str) -> CourseInfo:
    """Sinh viên phải đang theo học; giảng viên phụ trách và admin được xem để kiểm tra."""
    course = await course_info(course_id)
    if not course:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Khóa học không tồn tại.")
    if await is_course_staff(user, course) or await is_learning(user.id, course_id):
        return course
    raise HTTPException(status.HTTP_403_FORBIDDEN, "Bạn chưa ghi danh khóa học này.")


async def accessible_course_ids(user: CurrentUser) -> list[str]:
    """Các khóa người dùng được tìm kiếm khi không chỉ định khóa cụ thể."""
    async with connect() as conn:
        if user.role == "INSTRUCTOR":
            rows = await conn.execute(text("SELECT id FROM courses WHERE instructor_id = :u"), {"u": user.id})
        elif user.role == "STUDENT":
            rows = await conn.execute(
                text("SELECT course_id FROM enrollments WHERE user_id = :u AND status::text = ANY(:s)"), {"u": user.id, "s": list(LEARNING_STATUSES)},
            )
        else:
            return []
        return [row[0] for row in rows.all()]
