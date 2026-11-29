"""AI Tutor: lưu hội thoại và quy trình hỏi đáp RAG.

Mỗi câu hỏi chạy trong một tác vụ nền, đẩy sự kiện vào hàng đợi để route trả về dạng SSE. Sinh viên đóng
panel hay mất mạng giữa chừng thì tác vụ vẫn chạy hết và lưu câu trả lời; mở lại hội thoại là thấy.
"""

from __future__ import annotations

import asyncio
import json
import logging
import re
import time
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import text

from .. import events
from ..config import get_settings
from ..db import connect, transaction
from ..llm.client import StreamInfo, llm
from ..rag.retrieve import relevant_hits, retrieve
from ..usage import log_usage
from .guards import refund_quota, utc_now_naive
from .hint import matching_assignment
from .prompts import (
    NO_SOURCE_ANSWER,
    HistoryTurn,
    build_condense_messages,
    build_messages,
    cited_numbers,
    clean_condensed,
    conversation_title,
    fallback_query,
    needs_condense,
    source_payload,
)

log = logging.getLogger(__name__)

DEFAULT_TITLE = "Cuộc trò chuyện mới"
PENDING_WINDOW_S = 120   # đang có câu trả lời STREAMING thì chưa nhận câu hỏi mới trong hội thoại
STALE_STREAMING_S = 300  # STREAMING quá lâu (service khởi động lại giữa chừng) -> hiển thị là FAILED
CONDENSE_TIMEOUT_S = 4
FAILED_MESSAGE = "AI Tutor đang bận hoặc mất kết nối tới mô hình ngôn ngữ. Vui lòng thử lại sau ít phút."

_tasks: set[asyncio.Task[Any]] = set()


@dataclass(frozen=True)
class Conversation:
    id: str
    user_id: str
    course_id: str
    lesson_id: str | None
    title: str


# ---------------------------------------------------------------- lưu trữ


async def get_conversation(conversation_id: str, user_id: str) -> Conversation | None:
    async with connect() as conn:
        row = (await conn.execute(
            text("SELECT id, user_id, course_id, lesson_id, title FROM ai_tutor_conversations WHERE id = :id AND user_id = :u"),
            {"id": conversation_id, "u": user_id},
        )).mappings().first()
    return Conversation(**row) if row else None


async def list_conversations(user_id: str, course_id: str) -> list[dict]:
    async with connect() as conn:
        rows = (await conn.execute(
            text(
                """
                SELECT c.id, c.title, c.lesson_id, l.title AS lesson_title, c.created_at, c.updated_at,
                       COUNT(m.id) FILTER (WHERE m.sender::text = 'USER') AS question_count
                FROM ai_tutor_conversations c
                LEFT JOIN lessons l ON l.id = c.lesson_id
                LEFT JOIN ai_tutor_messages m ON m.conversation_id = c.id
                WHERE c.user_id = :u AND c.course_id = :c
                GROUP BY c.id, l.title
                ORDER BY c.updated_at DESC
                LIMIT 50
                """
            ),
            {"u": user_id, "c": course_id},
        )).mappings().all()
    return [dict(row) for row in rows]


# Câu hỏi "về chính bài đang học" (chip gợi ý trên app: "Cho mình một ví dụ minh họa", "Tóm tắt nội dung trong 5 ý"...)
# không có từ khóa chủ đề nên truy xuất không tìm ra nguồn; ghép tên bài vào câu truy xuất cho những câu dạng này.
_LESSON_SCOPED = re.compile(
    r"bài (này|học này|đang học)|tóm tắt|ý chính|khái niệm (chính|quan trọng)|ví dụ|minh họa|lỗi thường gặp|"
    r"nội dung (chính|bài)|giải thích (lại|giúp)|ôn tập|trọng tâm",
    re.IGNORECASE,
)


def lesson_scoped_query(query: str, lesson_title: str | None) -> str:
    if not lesson_title or lesson_title.lower() in query.lower() or not _LESSON_SCOPED.search(query):
        return query
    return f'{query} (bài "{lesson_title}")'


async def lesson_title(lesson_id: str | None) -> str | None:
    if not lesson_id:
        return None
    async with connect() as conn:
        return (await conn.execute(text("SELECT title FROM lessons WHERE id = :l"), {"l": lesson_id})).scalar()


async def lesson_in_course(lesson_id: str, course_id: str) -> bool:
    async with connect() as conn:
        found = (await conn.execute(text("SELECT 1 FROM lessons WHERE id = :l AND course_id = :c"), {"l": lesson_id, "c": course_id})).scalar()
    return bool(found)


async def create_conversation(user_id: str, course_id: str, lesson_id: str | None) -> dict:
    now = utc_now_naive()
    row = {"id": str(uuid.uuid4()), "user_id": user_id, "course_id": course_id, "lesson_id": lesson_id, "title": DEFAULT_TITLE, "now": now}
    async with transaction() as conn:
        await conn.execute(
            text(
                "INSERT INTO ai_tutor_conversations (id, user_id, course_id, lesson_id, title, created_at, updated_at) "
                "VALUES (:id, :user_id, :course_id, :lesson_id, :title, :now, :now)"
            ),
            row,
        )
    return {"id": row["id"], "title": DEFAULT_TITLE, "lesson_id": lesson_id, "created_at": now, "updated_at": now, "question_count": 0}


async def delete_conversation(conversation_id: str, user_id: str) -> bool:
    async with transaction() as conn:
        result = await conn.execute(text("DELETE FROM ai_tutor_conversations WHERE id = :id AND user_id = :u"), {"id": conversation_id, "u": user_id})
    return result.rowcount > 0


def present_status(status: str, created_at: datetime, now: datetime) -> str:
    if status == "STREAMING" and now - created_at > timedelta(seconds=STALE_STREAMING_S):
        return "FAILED"
    return status


async def conversation_messages(conversation_id: str) -> list[dict]:
    async with connect() as conn:
        rows = (await conn.execute(
            text(
                """
                SELECT id, sender::text AS sender, message, retrieved_sources, mode, status, model, latency_ms, feedback, created_at
                FROM ai_tutor_messages WHERE conversation_id = :id ORDER BY created_at, sender
                """
            ),
            {"id": conversation_id},
        )).mappings().all()
    now = utc_now_naive()
    return [{**row, "sources": row["retrieved_sources"] or [], "status": present_status(row["status"], row["created_at"], now)} for row in rows]


def pair_history(rows: list[dict]) -> list[HistoryTurn]:
    """Ghép câu hỏi với câu trả lời hoàn chỉnh ngay sau nó (bỏ lượt lỗi và lượt "không có trong tài liệu")."""
    turns: list[HistoryTurn] = []
    for previous, current in zip(rows, rows[1:]):
        if (
            previous["sender"] == "USER"
            and current["sender"] == "AI_ASSISTANT"
            and current["status"] == "COMPLETED"
            and current["mode"] in ("ANSWER", "HINT")
        ):
            turns.append(HistoryTurn(previous["message"], current["message"]))
    return turns


async def recent_history(conversation_id: str, turns: int) -> list[HistoryTurn]:
    async with connect() as conn:
        rows = (await conn.execute(
            text(
                """
                SELECT sender::text AS sender, message, mode, status FROM (
                    SELECT sender, message, mode, status, created_at FROM ai_tutor_messages
                    WHERE conversation_id = :id ORDER BY created_at DESC LIMIT :n
                ) recent ORDER BY created_at
                """
            ),
            {"id": conversation_id, "n": turns * 2 + 2},
        )).mappings().all()
    return pair_history([dict(row) for row in rows])[-turns:]


async def has_pending_answer(conversation_id: str) -> bool:
    async with connect() as conn:
        found = (await conn.execute(
            text("SELECT 1 FROM ai_tutor_messages WHERE conversation_id = :id AND status = 'STREAMING' AND created_at > :since LIMIT 1"),
            {"id": conversation_id, "since": utc_now_naive() - timedelta(seconds=PENDING_WINDOW_S)},
        )).scalar()
    return bool(found)


async def start_turn(conversation: Conversation, question: str) -> tuple[str, str, str]:
    """Lưu câu hỏi và chỗ cho câu trả lời (STREAMING). Trả về (id câu hỏi, id câu trả lời, tiêu đề hội thoại)."""
    now = utc_now_naive()
    user_id, ai_id = str(uuid.uuid4()), str(uuid.uuid4())
    title = conversation_title(question) if conversation.title == DEFAULT_TITLE else conversation.title
    async with transaction() as conn:
        await conn.execute(
            text(
                """
                INSERT INTO ai_tutor_messages (id, conversation_id, sender, message, status, created_at)
                VALUES (:uid, :cid, 'USER', :question, 'COMPLETED', :now),
                       (:aid, :cid, 'AI_ASSISTANT', '', 'STREAMING', :later)
                """
            ),
            {"uid": user_id, "aid": ai_id, "cid": conversation.id, "question": question, "now": now, "later": now + timedelta(milliseconds=1)},
        )
        await conn.execute(text("UPDATE ai_tutor_conversations SET title = :t, updated_at = :now WHERE id = :id"), {"t": title, "now": now, "id": conversation.id})
    return user_id, ai_id, title


async def finish_turn(message_id: str, conversation_id: str, *, answer: str, sources: list[dict], mode: str, status: str, model: str | None, latency_ms: int) -> None:
    async with transaction() as conn:
        await conn.execute(
            text(
                """
                UPDATE ai_tutor_messages
                SET message = :answer, retrieved_sources = CAST(:sources AS JSONB), mode = :mode, status = :status, model = :model, latency_ms = :latency
                WHERE id = :id
                """
            ),
            {"id": message_id, "answer": answer, "sources": json.dumps(sources, ensure_ascii=False), "mode": mode, "status": status, "model": model, "latency": latency_ms},
        )
        await conn.execute(text("UPDATE ai_tutor_conversations SET updated_at = :now WHERE id = :id"), {"now": utc_now_naive(), "id": conversation_id})


async def set_feedback(message_id: str, user_id: str, value: int, comment: str | None) -> bool:
    async with transaction() as conn:
        result = await conn.execute(
            text(
                """
                UPDATE ai_tutor_messages m SET feedback = :value, feedback_comment = :comment
                FROM ai_tutor_conversations c
                WHERE m.id = :id AND m.conversation_id = c.id AND c.user_id = :u
                  AND m.sender::text = 'AI_ASSISTANT' AND m.status = 'COMPLETED'
                """
            ),
            {"id": message_id, "u": user_id, "value": value or None, "comment": (comment or "").strip()[:1000] or None},
        )
    return result.rowcount > 0


# ---------------------------------------------------------------- hỏi đáp


def sse_event(event: str, data: Any) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False, default=str)}\n\n"


class TurnStream:
    """Kênh sự kiện giữa tác vụ nền và response SSE; None đánh dấu kết thúc."""

    def __init__(self) -> None:
        self.queue: asyncio.Queue[tuple[str, Any] | None] = asyncio.Queue()

    def emit(self, event: str, data: Any) -> None:
        self.queue.put_nowait((event, data))

    def close(self) -> None:
        self.queue.put_nowait(None)

    async def sse(self, heartbeat_s: float = 15.0):
        while True:
            try:
                item = await asyncio.wait_for(self.queue.get(), timeout=heartbeat_s)
            except TimeoutError:
                yield ": ping\n\n"
                continue
            if item is None:
                return
            yield sse_event(*item)


@dataclass
class TurnContext:
    conversation: Conversation
    question: str
    history: list[HistoryTurn]
    user_id: str
    actor_role: str
    is_staff: bool
    course_title: str
    lesson_id: str | None
    message_id: str
    title: str
    quota: dict = field(default_factory=dict)


def _ms(since: float) -> int:
    return int((time.perf_counter() - since) * 1000)


async def _no_match() -> tuple[None, float]:
    return None, 0.0


async def _condense(question: str, history: list[HistoryTurn]) -> str:
    """Câu hỏi nối tiếp ("còn cái thứ hai thì sao?") được viết lại thành câu độc lập trước khi truy xuất."""
    if not needs_condense(question, history):
        return question
    try:
        result = await asyncio.wait_for(llm().chat(build_condense_messages(question, history), role="fast", temperature=0), CONDENSE_TIMEOUT_S)
        return clean_condensed(result.content, fallback_query(question, history))
    except Exception as exc:  # noqa: BLE001 - viết lại thất bại: ghép câu hỏi trước
        log.warning("Condense question failed (%s): %s", type(exc).__name__, exc)
        return fallback_query(question, history)


async def run_turn(ctx: TurnContext, stream: TurnStream) -> None:
    s = get_settings()
    started = time.perf_counter()
    conversation = ctx.conversation
    info = StreamInfo()
    mode, status, error = "ANSWER", "COMPLETED", None
    parts: list[str] = []
    sources: list[dict] = []
    hint_title: str | None = None
    timings: dict[str, int] = {}
    try:
        mark = time.perf_counter()
        stream.emit("status", {"stage": "searching"})
        query = lesson_scoped_query(await _condense(ctx.question, ctx.history), await lesson_title(ctx.lesson_id))
        timings["condense"] = _ms(mark)
        mark = time.perf_counter()
        # Giảng viên được xem lời giải đầy đủ; sinh viên: so khớp đề bài tập song song với truy xuất.
        hits, (assignment, _score) = await asyncio.gather(
            retrieve(query, [conversation.course_id], lesson_id=ctx.lesson_id, limit=s.tutor_context_chunks * 2),
            _no_match() if ctx.is_staff else matching_assignment(ctx.question, conversation.course_id),
        )
        timings["retrieve"] = _ms(mark)
        hits = relevant_hits(hits, query)[: s.tutor_context_chunks]
        if not hits:
            mode = "NO_SOURCE"
        elif assignment:
            mode, hint_title = "HINT", assignment.title
        sources = source_payload(hits, [])
        stream.emit("meta", {
            "message_id": ctx.message_id, "conversation_id": conversation.id, "title": ctx.title, "mode": mode,
            "hint_assignment": hint_title, "quota": ctx.quota,
        })
        if mode == "NO_SOURCE":
            parts.append(NO_SOURCE_ANSWER)
            stream.emit("token", {"text": NO_SOURCE_ANSWER})
        else:
            stream.emit("sources", {"sources": sources})
            stream.emit("status", {"stage": "writing"})
            messages = build_messages(ctx.question, hits, ctx.history, course_title=ctx.course_title, hint_assignment=hint_title)
            async for piece in llm().stream_chat(messages, info, role="chat", temperature=0.3):
                if not parts:
                    timings["first_token"] = _ms(started)
                parts.append(piece)
                stream.emit("token", {"text": piece})
            if not "".join(parts).strip():
                raise RuntimeError(f"Model {info.model} trả về câu trả lời rỗng (finish_reason={info.finish_reason})")
            sources = source_payload(hits, cited_numbers("".join(parts), len(hits)))
    except asyncio.CancelledError:
        status, error = "FAILED", "cancelled"
        raise
    except Exception as exc:  # noqa: BLE001
        status, error = "FAILED", str(exc)
        log.warning("Tutor turn %s failed: %s", ctx.message_id, exc)
        stream.emit("error", {"message": FAILED_MESSAGE, "partial": bool(parts)})
    finally:
        answer = "".join(parts).strip()
        latency = _ms(started)
        log.info(
            "Tutor %s mode=%s status=%s condense=%sms retrieve=%sms first_token=%sms total=%sms model=%s",
            ctx.message_id[:8], mode, status, timings.get("condense"), timings.get("retrieve"), timings.get("first_token"), latency, info.model or "-",
        )
        try:
            await finish_turn(ctx.message_id, conversation.id, answer=answer, sources=sources, mode=mode, status=status, model=info.model or None, latency_ms=latency)
        except Exception as exc:  # noqa: BLE001
            log.exception("Saving tutor answer %s failed: %s", ctx.message_id, exc)
        if status == "COMPLETED":
            stream.emit("done", {"message_id": ctx.message_id, "mode": mode, "sources": sources, "latency_ms": latency, "first_token_ms": timings.get("first_token")})
        stream.close()
        if status == "FAILED":
            await refund_quota(ctx.user_id)
        await log_usage(
            "TUTOR", "OK" if status == "COMPLETED" and mode != "NO_SOURCE" else ("NO_SOURCE" if status == "COMPLETED" else "ERROR"),
            user_id=ctx.user_id, course_id=conversation.course_id, provider=info.provider or None, model=info.model or None,
            usage=info.usage, latency_ms=latency, error=error,
        )
        await events.track(
            "AI_TUTOR_ASK",
            user_id=ctx.user_id,
            actor_role=ctx.actor_role,
            course_id=conversation.course_id,
            entity_id=conversation.id,
            metadata={"mode": mode, "status": status, "sources": len(sources), "lesson_id": ctx.lesson_id, "latency_ms": latency},
        )


def start(ctx: TurnContext) -> TurnStream:
    stream = TurnStream()
    task = asyncio.create_task(run_turn(ctx, stream))
    _tasks.add(task)
    task.add_done_callback(_tasks.discard)
    return stream
