import pytest
from pydantic import BaseModel

from app.deps.auth import CurrentUser
from app.generation import jobs, structured
from app.generation.registry import GeneratorSpec
from app.generation.source import LessonSource, Segment, batches, split_text
from app.generation.structured import GenerationError, generate_json, parse_json
from app.llm.client import ChatResult
from app.routes.generate import can_view, learner_view


class Points(BaseModel):
    points: list[str]


class FakeLLM:
    def __init__(self, replies):
        self.replies = list(replies)
        self.calls = []

    async def chat(self, messages, **kwargs):
        self.calls.append((messages, kwargs))
        content, finish = self.replies.pop(0)
        return ChatResult(content=content, model="m", provider="p", latency_ms=5, usage={"prompt_tokens": 10, "completion_tokens": 5}, finish_reason=finish)


@pytest.fixture
def fake_llm(monkeypatch):
    async def no_log(*args, **kwargs):
        return None

    monkeypatch.setattr(structured, "log_usage", no_log)

    def install(*replies):
        client = FakeLLM(replies)
        monkeypatch.setattr(structured, "llm", lambda: client)
        return client

    return install


def test_parse_json_accepts_fenced_and_prefixed_output():
    assert parse_json('```json\n{"a": 1}\n```') == {"a": 1}
    assert parse_json('Đây là kết quả: {"a": [1, 2]}') == {"a": [1, 2]}
    with pytest.raises(ValueError):
        parse_json("không có json")


async def test_generate_json_uses_json_mode_and_returns_model(fake_llm):
    client = fake_llm(('{"points": ["a", "b"]}', "stop"))
    stats = structured.CallStats()
    value = await generate_json([{"role": "user", "content": "x"}], Points, feature="GEN_TEST", user_id="u", course_id="c", stats=stats)
    assert value.points == ["a", "b"]
    assert client.calls[0][1]["json_mode"] is True
    assert (stats.calls, stats.prompt_tokens, stats.completion_tokens) == (1, 10, 5)


async def test_invalid_output_is_repaired_once(fake_llm):
    client = fake_llm(('{"points": "không phải mảng"}', "stop"), ('{"points": ["ok"]}', "stop"))
    value = await generate_json([{"role": "user", "content": "x"}], Points, feature="GEN_TEST", user_id=None, course_id=None)
    assert value.points == ["ok"]
    repair_prompt = client.calls[1][0][-1]["content"]
    assert "chưa đúng định dạng" in repair_prompt and "points" in repair_prompt


async def test_second_invalid_output_fails_with_readable_error(fake_llm):
    fake_llm(('{"points": ["cắt giữa', "length"), ("{}", "stop"))
    with pytest.raises(GenerationError, match="sai định dạng sau 2 lần thử"):
        await generate_json([{"role": "user", "content": "x"}], Points, feature="GEN_TEST", user_id=None, course_id=None)


def test_source_hash_depends_on_content_version_and_params_not_order():
    base = jobs.source_hash("SUMMARY", "v1", "nội dung", {"a": 1, "b": 2})
    assert base == jobs.source_hash("SUMMARY", "v1", "nội dung", {"b": 2, "a": 1})
    assert base != jobs.source_hash("SUMMARY", "v2", "nội dung", {"a": 1, "b": 2})
    assert base != jobs.source_hash("SUMMARY", "v1", "nội dung đã sửa", {"a": 1, "b": 2})
    assert base != jobs.source_hash("NOTES", "v1", "nội dung", {"a": 1, "b": 2})


def test_lesson_fingerprint_changes_with_material_text():
    source = LessonSource("l", "c", "Bài 1", [Segment("Nội dung", "Bài học"), Segment("Trang 3", "slide.pdf", 3, "m1")])
    changed = LessonSource("l", "c", "Bài 1", [Segment("Nội dung", "Bài học"), Segment("Trang 3 đã sửa", "slide.pdf", 3, "m1")])
    assert source.fingerprint() != changed.fingerprint()
    assert source.segments[1].citation() == "slide.pdf, trang 3"


def test_batches_respect_size_and_split_long_segments():
    segments = [Segment("a" * 400, "Bài học"), Segment("b" * 300, "x.pdf", 1), Segment("c\n" * 600, "y.pdf", 2)]
    groups = batches(segments, 500)
    assert all(sum(len(s.text) for s in group) <= 500 for group in groups)
    assert sum(len(s.text.replace("\n", "")) for group in groups for s in group) == 400 + 300 + 600
    assert split_text("x" * 1200, 500) == ["x" * 500, "x" * 500, "x" * 200]


def spec(audience: str) -> GeneratorSpec:
    async def noop(*_args):
        return {}

    return GeneratorSpec(kind="T", version="1", audience=audience, feature="GEN_T", needs_lesson=True, source_text=noop, run=noop)


def test_visibility_rules_per_audience():
    student = CurrentUser("s1", "STUDENT", "SV")
    draft = {"requested_by": "gv", "status": "READY"}
    assert can_view(draft, spec("staff"), student, staff=False) is False
    assert can_view(draft, spec("staff"), student, staff=True) is True
    assert can_view({"requested_by": "s2", "status": "READY"}, spec("course"), student, staff=False) is True
    running = {"requested_by": "s2", "status": "RUNNING", "content": None}
    assert can_view(running, spec("course"), student, staff=False) is True  # SV khác cùng chờ tác vụ dùng chung
    assert learner_view({**running, "status": "READY", "content": {"x": 1}}, spec("course"), student, staff=False)["content"] == {"x": 1}
    assert can_view({"requested_by": "s1", "status": "RUNNING"}, spec("course"), student, staff=False) is True
    assert can_view({"requested_by": "s2", "status": "READY"}, spec("self"), student, staff=False) is False
    hidden = learner_view({"requested_by": "s2", "status": "REJECTED", "content": {"x": 1}}, spec("course"), student, staff=False)
    assert hidden["content"] is None and hidden["error"] == "Giảng viên đã ẩn nội dung này."


@pytest.fixture
def job_store(monkeypatch):
    updates = []
    notified = []
    row = {"id": "j1", "kind": "T", "requested_by": "u1", "params": {}, "status": "RUNNING", "progress": 5}

    async def claim(job_id, redelivered):
        return dict(row)

    async def update_job(job_id, **values):
        updates.append(values)
        return {**row, **values}

    async def notify(data):
        notified.append(data.get("status"))

    async def refund(user_id):
        updates.append({"refund": user_id})

    monkeypatch.setattr(jobs, "claim", claim)
    monkeypatch.setattr(jobs, "update_job", update_job)
    monkeypatch.setattr(jobs, "notify", notify)
    class ChargedCache:
        async def getdel(self, key):
            return "u1" if key == "gen:charged:j1" else None

    monkeypatch.setattr(jobs, "refund_quota", refund)
    monkeypatch.setattr(jobs, "_cache", lambda: ChargedCache())
    return updates, notified


async def test_run_job_reports_throttled_progress_and_stores_content(monkeypatch, job_store):
    updates, notified = job_store

    async def run(ctx):
        for pct in (6, 8, 20, 21, 50):
            await ctx.progress(pct)
        return {"summary": "ok"}

    async def noop(*_):
        return ""

    monkeypatch.setattr(jobs, "get_spec", lambda kind: GeneratorSpec("T", "1", "course", "GEN_T", True, noop, run))
    await jobs.run_job("j1")
    assert [u.get("progress") for u in updates] == [20, 50, 100]
    assert updates[-1]["status"] == "READY" and updates[-1]["content"] == {"summary": "ok"}
    assert notified[0] == "RUNNING" and notified[-1] == "READY"


async def test_run_job_failure_refunds_charged_quota(monkeypatch, job_store):
    updates, notified = job_store

    async def run(ctx):
        raise GenerationError("Bài học chưa có nội dung để tóm tắt.")

    async def noop(*_):
        return ""

    monkeypatch.setattr(jobs, "get_spec", lambda kind: GeneratorSpec("T", "1", "course", "GEN_T", True, noop, run))
    await jobs.run_job("j1")
    assert updates[0] == {"refund": "u1"}
    assert updates[-1] == {"status": "FAILED", "error": "Bài học chưa có nội dung để tóm tắt."}
    assert notified[-1] == "FAILED"


async def test_long_sources_are_condensed_group_by_group(monkeypatch):
    from app.generation.kinds import common

    seen = []

    async def fake_generate(messages, schema, **kwargs):
        seen.append(messages[-1]["content"])
        return common.MapResult(points=[common.MapPoint(text=f"Ý {len(seen)}", source="slide.pdf, trang 1")])

    monkeypatch.setattr(common, "generate_json", fake_generate)
    progress = []

    async def report(pct):
        progress.append(pct)

    short = LessonSource("l", "c", "Bài", [Segment("ngắn", "Bài học")])
    ctx = jobs.JobContext({"requested_by": "u", "course_id": "c"}, spec("staff"), progress=report)
    assert await common.condensed_source(ctx, short, purpose="tóm tắt") == ("[Nguồn: Bài học]\nngắn", False)
    assert seen == []

    long = LessonSource("l", "c", "Bài", [Segment("x" * 5000, "slide.pdf", page) for page in range(1, 11)])
    text, truncated = await common.condensed_source(ctx, long, purpose="tóm tắt")
    assert len(seen) == 4 and truncated is False  # 10 trang × 5k ký tự, mỗi nhóm ≤ 16k = 3 trang
    assert text.splitlines()[0] == "- Ý 1 [Nguồn: slide.pdf, trang 1]"
    assert progress[-1] == 70
