"""Sinh nội dung bằng AI (khung tác vụ dùng chung).

POST /api/ai/generate                 {kind, lesson_id?, course_id?, quiz_id?, params?, force?} -> tác vụ (mới hoặc dùng lại)
GET  /api/ai/jobs/{id}                trạng thái + nội dung (theo quyền của từng loại)
GET  /api/ai/contents?lesson_id&kind  các bản đã sinh của một bài (giảng viên: mọi trạng thái; SV: bản dùng chung đã sẵn sàng)
POST /api/ai/jobs/{id}/approve        giảng viên duyệt (có thể kèm nội dung đã sửa)
POST /api/ai/jobs/{id}/reject         giảng viên từ chối / ẩn
GET  /api/ai/lessons/{id}/summary-status  giảng viên: tóm tắt hiện tại có cũ so với nội dung bài không + bản AI gần nhất
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import text

from ..consumers.generate_consumer import enqueue
from ..db import connect
from ..deps.access import CourseInfo, is_course_staff, require_course_access
from ..deps.auth import CurrentUser, current_user
from ..generation import jobs
from ..generation.registry import GeneratorSpec, get_spec, kinds
from ..generation.source import load_lesson_source
from ..generation.structured import GenerationError

router = APIRouter(prefix="/api/ai", tags=["generate"])

VISIBLE_TO_LEARNERS = ("READY", "APPROVED")


class GenerateBody(BaseModel):
    kind: str
    course_id: str | None = None
    lesson_id: str | None = None
    quiz_id: str | None = None
    params: dict[str, Any] = Field(default_factory=dict)
    force: bool = False


class ApproveBody(BaseModel):
    content: dict[str, Any] | None = None


async def _lesson_course(lesson_id: str) -> str:
    async with connect() as conn:
        course_id = (await conn.execute(text("SELECT course_id FROM lessons WHERE id = :id"), {"id": lesson_id})).scalar()
    if not course_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Bài học không tồn tại.")
    return course_id


async def _quiz_course(quiz_id: str) -> str:
    async with connect() as conn:
        course_id = (await conn.execute(
            text("SELECT COALESCE(z.course_id, l.course_id) FROM quizzes z LEFT JOIN lessons l ON l.id = z.lesson_id WHERE z.id = :id"), {"id": quiz_id},
        )).scalar()
    if not course_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Quiz không tồn tại.")
    return course_id


def can_view(job: dict[str, Any], spec: GeneratorSpec | None, user: CurrentUser, staff: bool) -> bool:
    """Bản nháp cho giảng viên chỉ giảng viên xem; nội dung riêng chỉ chủ sở hữu; nội dung dùng chung mọi thành viên
    khóa theo dõi được (nội dung chỉ trả về khi đã sẵn sàng, xem `learner_view`)."""
    if staff:
        return True
    if spec is None or spec.audience == "staff":
        return False
    if spec.audience == "self":
        return job["requested_by"] == user.id
    return True


def learner_view(job: dict[str, Any], spec: GeneratorSpec | None, user: CurrentUser, staff: bool) -> dict[str, Any]:
    data = jobs.serialize(job)
    if not staff and job["status"] not in VISIBLE_TO_LEARNERS:
        data["content"] = None
    if not staff and spec is not None and spec.audience == "course" and job["status"] == "REJECTED":
        data["error"] = "Giảng viên đã ẩn nội dung này."
    return data


async def _require_job(job_id: str, user: CurrentUser) -> tuple[dict[str, Any], GeneratorSpec | None, CourseInfo, bool]:
    job = await jobs.load_job(job_id)
    if not job:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy nội dung AI.")
    course = await require_course_access(user, job["course_id"])
    staff = await is_course_staff(user, course)
    spec = get_spec(job["kind"])
    if not can_view(job, spec, user, staff):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Bạn không có quyền xem nội dung này.")
    return job, spec, course, staff


@router.post("/generate")
async def generate(body: GenerateBody, user: CurrentUser = Depends(current_user)) -> dict:
    spec = get_spec(body.kind)
    if spec is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Loại nội dung không hợp lệ. Hỗ trợ: {', '.join(kinds())}.")
    if spec.needs_lesson and not body.lesson_id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Cần chọn bài học nguồn.")
    course_id = body.course_id
    for owner in ([await _lesson_course(body.lesson_id)] if body.lesson_id else []) + ([await _quiz_course(body.quiz_id)] if body.quiz_id else []):
        if course_id and owner != course_id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Bài học / quiz không thuộc khóa học này.")
        course_id = owner
    if not course_id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Thiếu khóa học.")
    course = await require_course_access(user, course_id)
    staff = await is_course_staff(user, course)
    if not course.ai_enabled:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Khóa học này đang tắt các chức năng AI.")
    if spec.audience == "staff" and not staff:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Chỉ giảng viên phụ trách được tạo nội dung này.")
    params = body.params
    if spec.params_model is not None:
        try:
            params = spec.params_model.model_validate(body.params).model_dump(mode="json")
        except ValidationError as exc:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Tham số không hợp lệ: {exc.errors()[0]['msg']}") from exc
    request = jobs.GenerationRequest(body.kind, course_id, body.lesson_id, body.quiz_id, params, user.id)
    try:
        job, created = await jobs.create_job(request, force=body.force and staff, is_staff=staff)
    except jobs.QuotaExceededError as exc:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, str(exc)) from exc
    except GenerationError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
    if created:
        await enqueue(job["id"])
    return {"success": True, "data": {"job": learner_view(job, spec, user, staff), "reused": not created}}


@router.get("/jobs/{job_id}")
async def get_job(job_id: str, user: CurrentUser = Depends(current_user)) -> dict:
    job, spec, _course, staff = await _require_job(job_id, user)
    if job["status"] in jobs.ACTIVE:
        await jobs.watch(job_id, user.id)
    return {"success": True, "data": {"job": learner_view(job, spec, user, staff)}}


@router.get("/contents")
async def list_contents(
    lesson_id: str = Query(...), kind: str = Query(...), limit: int = Query(5, ge=1, le=20), user: CurrentUser = Depends(current_user),
) -> dict:
    spec = get_spec(kind)
    if spec is None:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Loại nội dung không hợp lệ.")
    course = await require_course_access(user, await _lesson_course(lesson_id))
    staff = await is_course_staff(user, course)
    async with connect() as conn:
        rows = (await conn.execute(
            text("SELECT * FROM ai_generated_contents WHERE lesson_id = :l AND kind = :k ORDER BY created_at DESC LIMIT :n"),
            {"l": lesson_id, "k": kind, "n": limit * 4},
        )).mappings().all()
    visible = [dict(row) for row in rows if can_view(dict(row), spec, user, staff)][:limit]
    return {"success": True, "data": {"items": [learner_view(row, spec, user, staff) for row in visible]}}


async def _require_staff_job(job_id: str, user: CurrentUser) -> tuple[dict[str, Any], GeneratorSpec | None]:
    job, spec, _course, staff = await _require_job(job_id, user)
    if not staff:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Chỉ giảng viên phụ trách được duyệt nội dung AI.")
    return job, spec


@router.post("/jobs/{job_id}/approve")
async def approve(job_id: str, body: ApproveBody, user: CurrentUser = Depends(current_user)) -> dict:
    job, spec = await _require_staff_job(job_id, user)
    if job["status"] not in ("READY", "APPROVED", "REJECTED"):
        raise HTTPException(status.HTTP_409_CONFLICT, "Nội dung chưa tạo xong, chưa thể duyệt.")
    content = body.content if body.content is not None else (job["content"] or {})
    if spec is not None and spec.content_model is not None:
        try:
            content = spec.content_model.model_validate(content).model_dump(mode="json")
        except ValidationError as exc:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Nội dung không hợp lệ: {exc.errors()[0]['msg']}") from exc
    if spec is not None and spec.approve is not None:
        try:
            content = await spec.approve(job, content, user)
        except GenerationError as exc:
            raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc
    updated = await jobs.update_job(job_id, status="APPROVED", content=content, approved_by=user.id,
                                    approved_at=datetime.now(timezone.utc).replace(tzinfo=None))
    await jobs.notify(updated)
    return {"success": True, "data": {"job": jobs.serialize(updated)}}


@router.post("/jobs/{job_id}/reject")
async def reject(job_id: str, user: CurrentUser = Depends(current_user)) -> dict:
    job, _spec = await _require_staff_job(job_id, user)
    if job["status"] in jobs.ACTIVE:
        raise HTTPException(status.HTTP_409_CONFLICT, "Nội dung đang được tạo, vui lòng đợi xong.")
    updated = await jobs.update_job(job_id, status="REJECTED", approved_by=user.id, approved_at=datetime.now(timezone.utc).replace(tzinfo=None))
    await jobs.notify(updated)
    return {"success": True, "data": {"job": jobs.serialize(updated)}}


@router.get("/lessons/{lesson_id}/summary-status")
async def summary_status(lesson_id: str, user: CurrentUser = Depends(current_user)) -> dict:
    course = await require_course_access(user, await _lesson_course(lesson_id))
    if not await is_course_staff(user, course):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Chỉ giảng viên phụ trách xem được trạng thái tóm tắt.")
    async with connect() as conn:
        lesson = (await conn.execute(
            text("SELECT summary, summary_source, summary_updated_at, summary_source_hash FROM lessons WHERE id = :id"), {"id": lesson_id},
        )).mappings().first()
        latest = (await conn.execute(
            text("SELECT * FROM ai_generated_contents WHERE lesson_id = :id AND kind = 'SUMMARY' ORDER BY created_at DESC LIMIT 1"), {"id": lesson_id},
        )).mappings().first()
    source = await load_lesson_source(lesson_id)
    stale = bool(
        lesson["summary_source"] == "AI" and lesson["summary_source_hash"] and source is not None
        and lesson["summary_source_hash"] != source.fingerprint()
    )
    if latest and latest["status"] in jobs.ACTIVE:
        await jobs.watch(latest["id"], user.id)
    return {"success": True, "data": {
        "summary_source": lesson["summary_source"],
        "summary_updated_at": lesson["summary_updated_at"],
        "stale": stale,
        "has_source": bool(source and source.segments),
        "latest": jobs.serialize(dict(latest)) if latest else None,
    }}
