from types import SimpleNamespace

import httpx
import pytest
from openai import APIStatusError

from app.config import Settings, normalize_openai_base_url
from app.envfile import update_env_text
from app.llm import client as llm_module
from app.llm.client import LLMClient, LLMUnavailableError, Provider, effective_settings, set_runtime_overrides
from app.system_settings import apply_llm_updates, mask_secret, merge_llm_config, public_llm_config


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


def test_normalize_openai_base_url_adds_v1_to_root_origin():
    assert normalize_openai_base_url("https://gcli.ggchan.dev") == "https://gcli.ggchan.dev/v1"
    assert normalize_openai_base_url("https://catiecli.sukaka.top/") == "https://catiecli.sukaka.top/v1"
    assert normalize_openai_base_url("https://gcli.ggchan.dev/v1") == "https://gcli.ggchan.dev/v1"
    assert normalize_openai_base_url("https://openrouter.ai/api/v1/") == "https://openrouter.ai/api/v1"
    assert normalize_openai_base_url("https://generativelanguage.googleapis.com/v1beta/openai/") == "https://generativelanguage.googleapis.com/v1beta/openai/"


def test_mask_secret_and_apply_llm_updates_preserve_existing_keys():
    assert mask_secret("") == ""
    assert mask_secret("short12") == "••••12"
    masked = mask_secret("gg-gcli-itzCX8UoSUwEmWHp5HIRJFsyyEm68EuAmnSoPhPkBg8")
    assert masked == "gg-gcl••••kBg8"

    base = {
        "llm_base_url": "https://gcli.ggchan.dev/v1",
        "proxy_api_key": "secret-key-12345678",
        "gemini_base_url": "https://generativelanguage.googleapis.com/v1beta/openai/",
        "gemini_api_key": "gemini-key-87654321",
        "llm_model_chat": "pg-gemini-3.8-flash",
        "llm_model_fast": "",
        "llm_model_fallbacks": "",
        "llm_reasoning_chat": "low",
        "llm_reasoning_fast": "none",
        "llm_timeout_seconds": 60.0,
        "presets": [],
    }
    # Không gửi key mới hoặc gửi chuỗi đã mask -> giữ nguyên key cũ
    updated = apply_llm_updates(base, {"llm_base_url": "https://catiecli.sukaka.top", "proxy_api_key": mask_secret(base["proxy_api_key"]), "llm_model_chat": "gemini-2.5-pro"})
    assert updated["llm_base_url"] == "https://catiecli.sukaka.top/v1"
    assert updated["proxy_api_key"] == "secret-key-12345678"
    assert updated["llm_model_chat"] == "gemini-2.5-pro"

    # Đổi sang key mới và xóa gemini key
    updated2 = apply_llm_updates(updated, {"proxy_api_key": "cat-new-key-99999999", "clear_gemini_api_key": True})
    assert updated2["proxy_api_key"] == "cat-new-key-99999999"
    assert updated2["gemini_api_key"] == ""

    merged = merge_llm_config({"llm_timeout_seconds": 999, "llm_reasoning_chat": "INVALID", "presets": [{"name": "Backup Proxy", "llm_base_url": "https://catiecli.sukaka.top", "proxy_api_key": "cat-1234567890"}]}, base=base)
    assert merged["llm_timeout_seconds"] == 300.0
    assert merged["llm_reasoning_chat"] == ""
    assert len(merged["presets"]) == 1
    assert merged["presets"][0]["llm_base_url"] == "https://catiecli.sukaka.top/v1"

    pub = public_llm_config(merged, has_custom_override=True)
    assert "proxy_api_key" not in pub
    assert pub["has_proxy_api_key"] is True
    assert "••••" in pub["proxy_api_key_masked"]
    assert "proxy_api_key" not in pub["presets"][0]
    assert "••••" in pub["presets"][0]["proxy_api_key_masked"]


def test_runtime_overrides_apply_to_effective_settings():
    base = settings(llm_base_url="https://gcli.ggchan.dev/v1", llm_model_chat="old-model")
    eff = effective_settings(base, {"llm_base_url": "https://catiecli.sukaka.top", "llm_model_chat": "new-model", "llm_reasoning_chat": "medium"})
    assert eff.llm_base_url == "https://catiecli.sukaka.top/v1"
    assert eff.llm_model_chat == "new-model"
    assert eff.reasoning_for("chat") == "medium"
    set_runtime_overrides(None)
