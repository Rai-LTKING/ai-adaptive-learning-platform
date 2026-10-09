"""AI Tutor (RAG) cho sinh viên: trả lời dựa trên tài liệu khóa học, có trích dẫn nguồn, stream SSE.

GET    /api/ai/tutor/status?course_id=...            trạng thái (bị khóa? hạn mức còn lại)
GET    /api/ai/tutor/conversations?course_id=...     danh sách hội thoại của tôi trong khóa
POST   /api/ai/tutor/conversations                   tạo hội thoại {course_id, lesson_id?}
GET    /api/ai/tutor/conversations/{id}              tin nhắn của hội thoại
DELETE /api/ai/tutor/conversations/{id}
POST   /api/ai/tutor/conversations/{id}/messages     hỏi {question, lesson_id?} -> text/event-stream
       sự kiện: status (searching | writing), meta, sources, token, done | error
POST   /api/ai/tutor/messages/{id}/feedback          {value: 1 | -1 | 0, comment?}
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from ..config import get_settings
from ..deps.access import CourseInfo, is_course_staff, require_course_access
from ..deps.auth import CurrentUser, current_user
from ..llm.client import llm
from ..state import ModelState
from ..tutor import service
from ..tutor.guards import Quota, QuotaExceeded, active_quiz_title, consume_quota, read_quota

router = APIRouter(prefix="/api/ai/tutor", tags=["tutor"])

DISABLED_MESSAGE = "Giảng viên đã tắt AI Tutor cho khóa học này."


class CreateConversationBody(BaseModel):
    course_id: str
    lesson_id: str | None = None


class AskBody(BaseModel):
    question: str = Field(min_length=1)
    lesson_id: str | None = None


class FeedbackBody(BaseModel):
    value: int = Field(ge=-1, le=1)
    comment: str | None = Field(default=None, max_length=1000)


def quota_payload(quota: Quota) -> dict:
    return {"used_today": quota.used_today, "daily_limit": quota.daily_limit, "remaining_today": quota.remaining_today}


async def blocked_reason(user: CurrentUser, course: CourseInfo, staff: bool) -> dict | None:
    """Giảng viên phụ trách / admin luôn dùng được để kiểm tra chất lượng câu trả lời."""
    if staff:
        return None
    if not course.ai_enabled:
        return {"reason": "DISABLED", "message": DISABLED_MESSAGE}
    quiz = await active_quiz_title(user.id, course.id)
    if quiz:
        return {
            "reason": "QUIZ_IN_PROGRESS",
            "message": f"AI Tutor tạm khóa trong lúc bạn làm bài kiểm tra \"{quiz}\". Nộp bài xong là dùng lại được.",
        }
    return None


def service_unavailable() -> str | None:
    if not llm().configured:
        return "AI Tutor chưa được cấu hình mô hình ngôn ngữ. Vui lòng báo quản trị viên."
    if not ModelState.ready.is_set():
        return "AI Tutor đang khởi động, vui lòng thử lại sau ít phút."
    return None


@router.get("/status")
async def tutor_status(course_id: str = Query(...), user: CurrentUser = Depends(current_user)) -> dict:
    course = await require_course_access(user, course_id)
    staff = await is_course_staff(user, course)
    return {
        "success": True,
        "data": {
            "ai_enabled": course.ai_enabled,
            "is_staff": staff,
            "blocked": await blocked_reason(user, course, staff),
            "unavailable": service_unavailable(),
            "quota": quota_payload(await read_quota(user.id, staff)),
            "max_question_chars": get_settings().tutor_max_question_chars,
        },
    }


@router.get("/conversations")
async def list_conversations(course_id: str = Query(...), user: CurrentUser = Depends(current_user)) -> dict:
    await require_course_access(user, course_id)
    return {"success": True, "data": await service.list_conversations(user.id, course_id)}


@router.post("/conversations", status_code=status.HTTP_201_CREATED)
async def create_conversation(body: CreateConversationBody, user: CurrentUser = Depends(current_user)) -> dict:
    await require_course_access(user, body.course_id)
    lesson_id = body.lesson_id if body.lesson_id and await service.lesson_in_course(body.lesson_id, body.course_id) else None
    return {"success": True, "data": await service.create_conversation(user.id, body.course_id, lesson_id)}


async def _own_conversation(conversation_id: str, user: CurrentUser) -> service.Conversation:
    conversation = await service.get_conversation(conversation_id, user.id)
    if not conversation:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy cuộc trò chuyện.")
    return conversation


@router.get("/conversations/{conversation_id}")
async def get_conversation(conversation_id: str, user: CurrentUser = Depends(current_user)) -> dict:
    conversation = await _own_conversation(conversation_id, user)
    await require_course_access(user, conversation.course_id)
    return {
        "success": True,
        "data": {
            "conversation": {"id": conversation.id, "title": conversation.title, "course_id": conversation.course_id, "lesson_id": conversation.lesson_id},
            "messages": await service.conversation_messages(conversation.id),
        },
    }


@router.delete("/conversations/{conversation_id}")
async def delete_conversation(conversation_id: str, user: CurrentUser = Depends(current_user)) -> dict:
    if not await service.delete_conversation(conversation_id, user.id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy cuộc trò chuyện.")
    return {"success": True}


@router.post("/conversations/{conversation_id}/messages")
async def ask(conversation_id: str, body: AskBody, user: CurrentUser = Depends(current_user)) -> StreamingResponse:
    settings = get_settings()
    conversation = await _own_conversation(conversation_id, user)
    course = await require_course_access(user, conversation.course_id)
    staff = await is_course_staff(user, course)

    question = body.question.strip()
    if not question:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Vui lòng nhập câu hỏi.")
    if len(question) > settings.tutor_max_question_chars:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"Câu hỏi quá dài (tối đa {settings.tutor_max_question_chars} ký tự).")
    blocked = await blocked_reason(user, course, staff)
    if blocked:
        code = status.HTTP_423_LOCKED if blocked["reason"] == "QUIZ_IN_PROGRESS" else status.HTTP_403_FORBIDDEN
        raise HTTPException(code, blocked["message"])
    unavailable = service_unavailable()
    if unavailable:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, unavailable)
    if await service.has_pending_answer(conversation.id):
        raise HTTPException(status.HTTP_409_CONFLICT, "AI Tutor đang trả lời câu hỏi trước, vui lòng đợi một chút.")
    try:
        quota = await consume_quota(user.id, staff)
    except QuotaExceeded as exc:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, str(exc))

    history = await service.recent_history(conversation.id, settings.tutor_history_turns)
    _user_message_id, message_id, title = await service.start_turn(conversation, question)
    stream = service.start(
        service.TurnContext(
            conversation=conversation,
            question=question,
            history=history,
            user_id=user.id,
            actor_role=user.role,
            is_staff=staff,
            course_title=course.title,
            lesson_id=body.lesson_id or conversation.lesson_id,
            message_id=message_id,
            title=title,
            quota=quota_payload(quota),
        )
    )
    return StreamingResponse(
        stream.sse(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no", "Connection": "keep-alive"},
    )


@router.post("/messages/{message_id}/feedback")
async def feedback(message_id: str, body: FeedbackBody, user: CurrentUser = Depends(current_user)) -> dict:
    if not await service.set_feedback(message_id, user.id, body.value, body.comment):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy câu trả lời.")
    return {"success": True}
