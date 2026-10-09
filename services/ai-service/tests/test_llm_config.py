from types import SimpleNamespace

import httpx
import pytest
from openai import APIStatusError

from app.config import Settings
from app.envfile import update_env_text
from app.llm import client as llm_module
from app.llm.client import LLMClient, LLMUnavailableError, Provider


def settings(**overrides) -> Settings:
    base = {"database_url": "postgresql://u:p@h/db", "jwt_secret": "x", "proxy_api_key": "", "gemini_api_key": "",
            "llm_model_chat": "", "llm_model_fast": "", "llm_model_fallbacks": "", "llm_reasoning_chat": "", "llm_reasoning_fast": ""}
    base.update(overrides)
    return Settings(_env_file=None, **base)


def test_models_per_role_with_fallbacks():
    s = settings(llm_model_chat="gemini-3.8-flash", llm_model_fallbacks="gemini-3-flash-preview, gemini-3.8-flash ,gemini-2.5-pro")
    assert s.models_for("chat") == ["gemini-3.8-flash", "gemini-3-flash-preview", "gemini-2.5-pro"]
    # fast trống -> dùng model chính
    assert s.models_for("fast")[0] == "gemini-3.8-flash"
    s = settings(llm_model_chat="a", llm_model_fast="b")
    assert s.models_for("fast") == ["b"]


def test_reasoning_levels_are_validated():
    s = settings(llm_reasoning_chat="LOW", llm_reasoning_fast="extreme")
    assert s.reasoning_for("chat") == "low"
    assert s.reasoning_for("fast") is None


def test_update_env_text_keeps_comments_and_inserts_missing_keys_after_anchor():
    text = "# LLM\nLLM_MODEL_CHAT=old\n# fast\nLLM_MODEL_FAST=\nLLM_TIMEOUT_SECONDS=60\n# commented\n#LLM_MODEL_FALLBACKS=x\n"
    out = update_env_text(text, {"LLM_MODEL_CHAT": "gemini-3.8-flash", "LLM_MODEL_FALLBACKS": "a,b", "LLM_REASONING_CHAT": "low"}, anchor="LLM_MODEL_FAST")
    lines = out.splitlines()
    assert lines[1] == "LLM_MODEL_CHAT=gemini-3.8-flash"
    assert lines[3:6] == ["LLM_MODEL_FAST=", "LLM_MODEL_FALLBACKS=a,b", "LLM_REASONING_CHAT=low"]
    assert "#LLM_MODEL_FALLBACKS=x" in lines  # dòng comment giữ nguyên
    assert update_env_text("A=1", {"B": "has space"}).splitlines() == ["A=1", "", 'B="has space"']


def _status_error(code: int, message: str) -> APIStatusError:
    request = httpx.Request("POST", "https://proxy/v1/chat/completions")
    return APIStatusError(message, response=httpx.Response(code, request=request), body=None)


class FakeCompletions:
    def __init__(self, behaviour):
        self.behaviour = behaviour  # model -> list of exceptions / "ok"
        self.calls: list[dict] = []

    async def create(self, **kwargs):
        self.calls.append(kwargs)
        script = self.behaviour.get(kwargs["model"], ["ok"])
        outcome = script.pop(0) if len(script) > 1 else script[0]
        if isinstance(outcome, Exception):
            raise outcome
        return SimpleNamespace(
            model=kwargs["model"],
            usage=None,
            choices=[SimpleNamespace(finish_reason="stop", message=SimpleNamespace(content=f"answer from {kwargs['model']}"))],
        )


def fake_client(s: Settings, behaviour) -> tuple[LLMClient, FakeCompletions]:
    completions = FakeCompletions(behaviour)
    provider = Provider("proxy", SimpleNamespace(chat=SimpleNamespace(completions=completions)))
    return LLMClient(s, providers=[provider]), completions


@pytest.fixture(autouse=True)
def no_sleep(monkeypatch):
    monkeypatch.setattr(llm_module, "RETRY_DELAYS", (0.0, 0.0))


async def test_falls_back_to_next_model_when_model_is_removed():
    s = settings(llm_model_chat="gemini-3.8-flash", llm_model_fallbacks="gemini-3-flash-preview", llm_reasoning_chat="low")
    client, calls = fake_client(s, {"gemini-3.8-flash": [_status_error(404, "model not found")]})
    result = await client.chat([{"role": "user", "content": "hi"}])
    assert result.model == "gemini-3-flash-preview" and result.fallback_used
    assert [c["model"] for c in calls.calls] == ["gemini-3.8-flash", "gemini-3-flash-preview"]
    assert calls.calls[0]["reasoning_effort"] == "low"


async def test_retries_rate_limits_then_succeeds_on_same_model():
    s = settings(llm_model_chat="m1")
    client, calls = fake_client(s, {"m1": [_status_error(429, "quota"), "ok"]})
    result = await client.chat([{"role": "user", "content": "hi"}])
    assert result.model == "m1" and not result.fallback_used and len(calls.calls) == 2


async def test_drops_reasoning_when_model_rejects_it():
    s = settings(llm_model_chat="m1", llm_reasoning_chat="low")
    client, calls = fake_client(s, {"m1": [_status_error(400, "reasoning_effort is not supported"), "ok"]})
    await client.chat([{"role": "user", "content": "hi"}])
    assert "reasoning_effort" in calls.calls[0] and "reasoning_effort" not in calls.calls[1]


async def test_fast_role_uses_its_own_model_and_reasoning():
    s = settings(llm_model_chat="big", llm_model_fast="small", llm_reasoning_fast="none")
    client, calls = fake_client(s, {})
    await client.chat([{"role": "user", "content": "hi"}], role="fast")
    assert calls.calls[0]["model"] == "small" and calls.calls[0]["reasoning_effort"] == "none"


async def test_raises_when_every_model_fails():
    s = settings(llm_model_chat="a", llm_model_fallbacks="b")
    client, _ = fake_client(s, {"a": [_status_error(404, "model gone")], "b": [_status_error(500, "boom")]})
    with pytest.raises(LLMUnavailableError):
        await client.chat([{"role": "user", "content": "hi"}])


def test_client_reloads_when_env_files_change(monkeypatch):
    signature = {"value": (("a.env", 1),)}
    monkeypatch.setattr(llm_module, "env_signature", lambda: signature["value"])
    monkeypatch.setattr(llm_module, "LLMClient", lambda: SimpleNamespace(status=lambda: {"models": {"chat": [], "fast": []}}))
    monkeypatch.setattr(llm_module, "_client", None)
    monkeypatch.setattr(llm_module, "_signature", None)
    first = llm_module.llm()
    assert llm_module.llm() is first  # file không đổi: dùng lại
    signature["value"] = (("a.env", 2),)
    assert llm_module.llm() is not first  # sửa .env: tạo client mới với model mới
