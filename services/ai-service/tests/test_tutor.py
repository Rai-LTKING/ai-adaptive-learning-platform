import asyncio
import json
from datetime import datetime, timedelta
from types import SimpleNamespace

import httpx
import pytest
from openai import APIStatusError

from app.config import Settings
from app.llm import client as llm_module
from app.llm.client import LLMClient, LLMUnavailableError, Provider, StreamInfo
from app.rag.retrieve import Hit, cosine
from app.tutor.hint import OpenAssignment, best_match
from app.tutor.prompts import (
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
from app.tutor.service import STALE_STREAMING_S, TurnStream, pair_history, present_status, sse_event


def hit(n: int, text: str = "Engagement Score gồm năm thành phần.", **kw) -> Hit:
    base = dict(point_id=f"p{n}", text=text, course_id="c1", lesson_id="l1", material_id=None, source_type="LESSON_CONTENT",
                source_title="Nội dung bài", lesson_title="Bài 3: Engagement", file_url=None, page=None, chunk_index=n, dense_score=0.84)
    base.update(kw)
    return Hit(**base)


def test_prompt_numbers_sources_and_keeps_question_last():
    hits = [hit(1), hit(2, text="Trọng số R = 0.25", source_type="MATERIAL", source_title="slide.pdf", page=4, lesson_title=None)]
    messages = build_messages("Engagement tính thế nào?", hits, [HistoryTurn("LRS là gì?", "LRS lưu statement [1].")], course_title="Learning Analytics")
    assert messages[0]["role"] == "system" and "Learning Analytics" in messages[0]["content"]
    assert "CHẾ ĐỘ GỢI Ý" not in messages[0]["content"]
    assert [m["role"] for m in messages] == ["system", "user", "assistant", "user"]
    last = messages[-1]["content"]
    assert "[1] (Bài: Bài 3: Engagement | Nguồn: Nội dung bài)" in last
    assert "[2] (Tài liệu chung của khóa | Nguồn: slide.pdf | trang 4)\nTrọng số R = 0.25" in last
    assert last.endswith("CÂU HỎI: Engagement tính thế nào?")


def test_hint_mode_adds_rule_with_assignment_title():
    messages = build_messages("Tính Engagement cho bảng sau", [hit(1)], [], course_title="LA", hint_assignment="Bài tập 2")
    assert "CHẾ ĐỘ GỢI Ý" in messages[0]["content"] and '"Bài tập 2"' in messages[0]["content"]


def test_condense_uses_recent_history_only():
    history = [HistoryTurn(f"câu {i}", f"đáp {i}") for i in range(5)]
    content = build_condense_messages("còn cái thứ hai?", history)[1]["content"]
    assert "câu 1" not in content and "câu 2" in content and content.endswith("Câu hỏi cuối: còn cái thứ hai?")
    assert clean_condensed('  "Thành phần thứ hai của Engagement là gì?" ', "x") == "Thành phần thứ hai của Engagement là gì?"
    assert clean_condensed("", "gốc") == "gốc"
    assert clean_condensed("Câu hỏi:\n\nTrả lời dài...", "gốc") == "gốc"


def test_only_follow_up_questions_are_rewritten():
    history = [HistoryTurn("Engagement Score gồm những thành phần nào?", "Năm thành phần [1].")]
    assert not needs_condense("Vậy nó là gì?", [])
    assert needs_condense("Vậy thành phần nào chiếm trọng số lớn nhất, vì sao?", history)
    assert needs_condense("Còn cái thứ hai?", history)
    assert needs_condense("Ví dụ cụ thể?", history)  # quá ngắn
    assert not needs_condense("Learning Record Store lưu những dữ liệu gì trong hệ thống?", history)
    assert fallback_query("Ví dụ cụ thể?", history) == "Engagement Score gồm những thành phần nào? Ví dụ cụ thể?"


def test_citations_are_deduplicated_and_bounded():
    answer = "Gồm năm thành phần [1]. Trọng số [3][1]. Không có nguồn [7] hay [0]."
    assert cited_numbers(answer, 3) == [1, 3]
    payload = source_payload([hit(1), hit(2), hit(3)], [1, 3])
    assert [s["cited"] for s in payload] == [True, False, True]
    assert payload[0]["n"] == 1 and payload[0]["similarity"] == 0.84


def test_conversation_title_is_short():
    assert conversation_title("  LRS   là gì? ") == "LRS là gì?"
    title = conversation_title("a" * 100)
    assert len(title) == 60 and title.endswith("...")


def test_history_skips_failed_and_no_source_turns():
    rows = [
        {"sender": "USER", "message": "q1", "mode": None, "status": "COMPLETED"},
        {"sender": "AI_ASSISTANT", "message": "a1", "mode": "ANSWER", "status": "COMPLETED"},
        {"sender": "USER", "message": "q2", "mode": None, "status": "COMPLETED"},
        {"sender": "AI_ASSISTANT", "message": NO_SOURCE_ANSWER, "mode": "NO_SOURCE", "status": "COMPLETED"},
        {"sender": "USER", "message": "q3", "mode": None, "status": "COMPLETED"},
        {"sender": "AI_ASSISTANT", "message": "", "mode": "ANSWER", "status": "FAILED"},
        {"sender": "USER", "message": "q4", "mode": None, "status": "COMPLETED"},
        {"sender": "AI_ASSISTANT", "message": "a4", "mode": "HINT", "status": "COMPLETED"},
    ]
    assert pair_history(rows) == [HistoryTurn("q1", "a1"), HistoryTurn("q4", "a4")]


def test_stale_streaming_answer_is_shown_as_failed():
    now = datetime(2026, 10, 9, 10, 0, 0)
    assert present_status("STREAMING", now - timedelta(seconds=30), now) == "STREAMING"
    assert present_status("STREAMING", now - timedelta(seconds=STALE_STREAMING_S + 1), now) == "FAILED"
    assert present_status("COMPLETED", now - timedelta(days=3), now) == "COMPLETED"


def test_sse_event_is_one_data_line_with_unicode():
    chunk = sse_event("token", {"text": "dòng 1\ndòng 2"})
    assert chunk.startswith("event: token\ndata: ") and chunk.endswith("\n\n")
    assert chunk.count("\n") == 3
    assert json.loads(chunk.split("data: ", 1)[1]) == {"text": "dòng 1\ndòng 2"}


async def test_turn_stream_sends_heartbeat_then_events_until_closed():
    stream = TurnStream()
    out: list[str] = []

    async def consume():
        async for chunk in stream.sse(heartbeat_s=0.01):
            out.append(chunk)

    task = asyncio.create_task(consume())
    await asyncio.sleep(0.03)
    stream.emit("token", {"text": "xin chào"})
    stream.close()
    await asyncio.wait_for(task, 1)
    assert out[0] == ": ping\n\n"
    assert out[-1].startswith("event: token")


def test_best_match_uses_true_cosine_on_unnormalised_vectors():
    a = OpenAssignment("a1", "Bài 1", "", datetime(2026, 1, 1))
    b = OpenAssignment("a2", "Bài 2", "", datetime(2026, 1, 1))
    # fastembed trả vector chưa chuẩn hóa: vector dài hơn không được thắng chỉ vì độ dài
    assignment, score = best_match([20.0, 0.0], [(a, [60.0, 80.0]), (b, [9.0, 4.36])])
    assert assignment is b and score == pytest.approx(0.9, abs=1e-3)
    assert best_match([1.0, 0.0], []) == (None, 0.0)
    assert cosine([3.0, 4.0], [6.0, 8.0]) == pytest.approx(1.0)
    assert cosine([0.0, 0.0], [1.0, 0.0]) == 0.0


async def test_short_questions_never_enter_hint_mode(monkeypatch):
    from app.tutor import hint as hint_module

    async def fail(_course_id):
        raise AssertionError("không cần đọc bài tập cho câu hỏi ngắn")

    monkeypatch.setattr(hint_module, "open_assignments", fail)
    assert await hint_module.matching_assignment("Engagement Score được tính trong bao nhiêu ngày?", "c1") == (None, 0.0)


# ---------------------------------------------------------------- stream_chat


def settings(**overrides) -> Settings:
    base = {"database_url": "postgresql://u:p@h/db", "jwt_secret": "x", "proxy_api_key": "", "gemini_api_key": "",
            "llm_model_chat": "m1", "llm_model_fast": "", "llm_model_fallbacks": "m2", "llm_reasoning_chat": "low", "llm_reasoning_fast": ""}
    base.update(overrides)
    return Settings(_env_file=None, **base)


def _status_error(code: int, message: str) -> APIStatusError:
    request = httpx.Request("POST", "https://proxy/v1/chat/completions")
    return APIStatusError(message, response=httpx.Response(code, request=request), body=None)


def chunk(content: str | None = None, finish: str | None = None):
    return SimpleNamespace(usage=None, choices=[SimpleNamespace(finish_reason=finish, delta=SimpleNamespace(content=content))])


class FakeStream:
    def __init__(self, items):
        self.items = list(items)

    def __aiter__(self):
        return self

    async def __anext__(self):
        if not self.items:
            raise StopAsyncIteration
        item = self.items.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


class FakeCompletions:
    def __init__(self, behaviour):
        self.behaviour = behaviour
        self.calls: list[str] = []

    async def create(self, **kwargs):
        assert kwargs["stream"] is True
        self.calls.append(kwargs["model"])
        outcome = self.behaviour[kwargs["model"]]
        if isinstance(outcome, Exception):
            raise outcome
        return FakeStream(outcome)


@pytest.fixture(autouse=True)
def no_sleep(monkeypatch):
    monkeypatch.setattr(llm_module, "RETRY_DELAYS", (0.0, 0.0))


def client(behaviour) -> tuple[LLMClient, FakeCompletions]:
    completions = FakeCompletions(behaviour)
    return LLMClient(settings(), providers=[Provider("proxy", SimpleNamespace(chat=SimpleNamespace(completions=completions)))]), completions


async def test_stream_falls_back_before_first_token():
    llm, completions = client({"m1": _status_error(404, "model not found"), "m2": [chunk("Xin "), chunk("chào"), chunk(None, "stop")]})
    info = StreamInfo()
    text = "".join([piece async for piece in llm.stream_chat([{"role": "user", "content": "hi"}], info)])
    assert text == "Xin chào"
    assert completions.calls == ["m1", "m2"]
    assert info.model == "m2" and info.fallback_used and info.finish_reason == "stop" and info.first_token_ms is not None


async def test_stream_error_after_first_token_is_raised_not_retried():
    llm, completions = client({"m1": [chunk("Một phần"), _status_error(500, "upstream reset")], "m2": [chunk("khác")]})
    received: list[str] = []
    with pytest.raises(APIStatusError):
        async for piece in llm.stream_chat([{"role": "user", "content": "hi"}], StreamInfo()):
            received.append(piece)
    assert received == ["Một phần"]
    assert completions.calls == ["m1"]


async def test_stream_raises_unavailable_when_every_model_fails():
    llm, _ = client({"m1": _status_error(404, "model not found"), "m2": _status_error(404, "model not found")})
    with pytest.raises(LLMUnavailableError):
        async for _ in llm.stream_chat([{"role": "user", "content": "hi"}], StreamInfo()):
            pass
