"""Luyện tập cá nhân.

POST /api/ai/practice                  {course_id, topic_id? | lesson_id?, count?} -> bài luyện tập (hoặc đang chờ AI soạn câu)
GET  /api/ai/practice?course_id=...    lịch sử luyện tập của sinh viên trong khóa
GET  /api/ai/practice/{id}             bài đang làm / kết quả
POST /api/ai/practice/{id}/submit      {answers: {question_id: answer}} -> chấm ngay, tính vào mức thành thạo (trọng số 0.5)
POST /api/ai/practice/{id}/report      {question_id, reason} -> "Báo câu sai"
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from .. import realtime
from ..consumers.adaptive_consumer import debouncer
from ..consumers.generate_consumer import enqueue
from ..deps.access import is_course_staff, is_learning, require_course_access
from ..deps.auth import CurrentUser, current_user
from ..generation import jobs
from ..practice import service
from ..practice.service import PracticeError
from ..tutor.guards import active_quiz_title

router = APIRouter(prefix="/api/ai/practice", tags=["practice"])


class StartBody(BaseModel):
    course_id: str
    topic_id: str | None = None
    lesson_id: str | None = None
    count: int = Field(default=service.SESSION_SIZE, ge=3, le=10)


class SubmitBody(BaseModel):
    answers: dict[str, Any] = Field(default_factory=dict)


class ReportBody(BaseModel):
    question_id: str
    reason: str = Field(min_length=3, max_length=500)


def _http(error: PracticeError) -> HTTPException:
    return HTTPException(error.status, error.message)


@router.post("")
async def start(body: StartBody, user: CurrentUser = Depends(current_user)) -> dict:
    course = await require_course_access(user, body.course_id)
    staff = await is_course_staff(user, course)
    if not staff:
        quiz = await active_quiz_title(user.id, body.course_id)
        if quiz:
            raise HTTPException(status.HTTP_423_LOCKED, f"Bạn đang làm bài “{quiz}”. Luyện tập sẽ mở lại sau khi nộp bài.")
    try:
        name, topic_ids = await service.topic_scope(body.course_id, body.topic_id, body.lesson_id)
        resumed = await service.open_session(user.id, body.course_id, body.topic_id, body.lesson_id)
        if resumed:
            return {"success": True, "data": {"status": "READY", "session": service.session_view(resumed)}}
        seen = await service.recently_seen(user.id, body.course_id)
        picked = service.pick(await service.bank_questions(body.course_id, topic_ids), body.count, seen)
        if len(picked) < body.count and course.ai_enabled:
            job, created = await service.ai_job_for(user.id, body.course_id, body.topic_id, body.lesson_id, is_staff=staff)
            if created:
                await enqueue(job["id"])
            if job["status"] in jobs.ACTIVE:
                return {"success": True, "data": {"status": "GENERATING", "topic_name": name, "job": jobs.serialize(job, with_content=False)}}
            if job["status"] in ("READY", "APPROVED"):
                pool = [q for q in service.ai_pool(job, body.topic_id, body.lesson_id) if q["id"] not in {p["id"] for p in picked}]
                picked += service.pick(pool, body.count - len(picked), seen)
            elif not picked:
                raise PracticeError(503, job.get("error") or "Chưa soạn được câu luyện tập cho chủ đề này, vui lòng thử lại sau.")
        if not picked:
            raise PracticeError(404, "Chưa có câu hỏi luyện tập cho nội dung này.")
        session = await service.create_session(user.id, body.course_id, body.topic_id, None if body.topic_id else body.lesson_id, picked)
    except PracticeError as error:
        raise _http(error) from error
    except jobs.QuotaExceededError as error:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, str(error)) from error
    except jobs.GenerationError as error:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(error)) from error
    return {"success": True, "data": {"status": "READY", "session": service.session_view(session)}}


@router.get("")
async def list_sessions(course_id: str = Query(...), user: CurrentUser = Depends(current_user)) -> dict:
    await require_course_access(user, course_id)
    return {"success": True, "data": {"items": await service.history(user.id, course_id)}}


@router.get("/{session_id}")
async def get_session(session_id: str, user: CurrentUser = Depends(current_user)) -> dict:
    try:
        return {"success": True, "data": {"session": service.session_view(await service.load_session(session_id, user.id))}}
    except PracticeError as error:
        raise _http(error) from error


@router.post("/{session_id}/submit")
async def submit(session_id: str, body: SubmitBody, user: CurrentUser = Depends(current_user)) -> dict:
    try:
        row = await service.submit(session_id, user.id, body.answers)
    except PracticeError as error:
        raise _http(error) from error
    if await is_learning(user.id, row["course_id"]) and user.role == "STUDENT":
        debouncer().schedule(user.id, row["course_id"], True)  # cập nhật mức thành thạo + lộ trình
    return {"success": True, "data": {"session": service.session_view(row)}}


@router.post("/{session_id}/report")
async def report(session_id: str, body: ReportBody, user: CurrentUser = Depends(current_user)) -> dict:
    try:
        row = await service.report(session_id, user.id, body.question_id, body.reason)
    except PracticeError as error:
        raise _http(error) from error
    await realtime.publish(realtime.staff_room(row["course_id"]), "ai:question_reported", {
        "course_id": row["course_id"], "session_id": session_id, "question_id": body.question_id, "reason": body.reason[:500],
    })
    return {"success": True, "data": {"reported": [item["question_id"] for item in row["reports"]]}}
