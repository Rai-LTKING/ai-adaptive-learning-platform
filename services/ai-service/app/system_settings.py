"""Hạn mức và cấu hình LLM động do Admin chỉnh trong /admin (bảng System_Settings).

- `ai.limits`: hạn mức câu hỏi Tutor và lượt tạo nội dung AI mỗi sinh viên / ngày (bộ đệm 60 giây).
- `ai.llm_config`: cấu hình máy chủ LLM (Base URL, Proxy API Key, Gemini API Key, Model chính/phụ/dự phòng,
  mức suy luận, timeout và danh sách Preset dự phòng). Khi Admin lưu trên giao diện, cấu hình được ghi vào
  PostgreSQL `system_settings`, đồng bộ sang `services/ai-service/.env` (nếu có quyền ghi) và nạp nóng
  (hot-reload) ngay vào `LLMClient` mà không cần khởi động lại `ai-service`.
"""

from __future__ import annotations

import json
import logging
import time
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import text

from .config import REASONING_LEVELS, SERVICE_ENV_FILE, Settings, get_settings, normalize_openai_base_url, split_list
from .db import connect, transaction
from .envfile import update_env_text
from .llm.client import llm, set_runtime_overrides

log = logging.getLogger(__name__)

LIMITS_KEY = "ai.limits"
LLM_CONFIG_KEY = "ai.llm_config"
CACHE_SECONDS = 60
_cache: tuple[float, dict[str, int]] | None = None
_llm_cache: tuple[dict[str, Any], bool] | None = None

ENV_FIELD_MAP = {
    "llm_base_url": "LLM_BASE_URL",
    "proxy_api_key": "PROXY_API_KEY",
    "gemini_base_url": "GEMINI_BASE_URL",
    "gemini_api_key": "GEMINI_API_KEY",
    "llm_model_chat": "LLM_MODEL_CHAT",
    "llm_model_fast": "LLM_MODEL_FAST",
    "llm_model_fallbacks": "LLM_MODEL_FALLBACKS",
    "llm_reasoning_chat": "LLM_REASONING_CHAT",
    "llm_reasoning_fast": "LLM_REASONING_FAST",
    "llm_timeout_seconds": "LLM_TIMEOUT_SECONDS",
}


def defaults() -> dict[str, int]:
    s = get_settings()
    return {"tutor_daily_limit": s.tutor_daily_limit, "generate_daily_limit": s.generate_daily_limit}


def merge(stored: Any) -> dict[str, int]:
    values = defaults()
    if isinstance(stored, str):
        stored = json.loads(stored)
    if isinstance(stored, dict):
        for key in values:
            if isinstance(stored.get(key), int) and stored[key] > 0:
                values[key] = stored[key]
    return values


async def ai_limits() -> dict[str, int]:
    global _cache
    if _cache and time.monotonic() - _cache[0] < CACHE_SECONDS:
        return _cache[1]
    try:
        async with connect() as conn:
            stored = (await conn.execute(text("SELECT value FROM system_settings WHERE key = :k"), {"k": LIMITS_KEY})).scalar()
    except Exception:  # noqa: BLE001 - DB lỗi: dùng giá trị mặc định
        stored = None
    values = merge(stored)
    _cache = (time.monotonic(), values)
    return values


async def save_ai_limits(values: dict[str, int], user_id: str) -> dict[str, int]:
    global _cache
    merged = merge(values)
    async with transaction() as conn:
        await conn.execute(
            text(
                """
                INSERT INTO system_settings (key, value, updated_by, updated_at) VALUES (:k, CAST(:v AS jsonb), :u, :now)
                ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at
                """
            ),
            {"k": LIMITS_KEY, "v": json.dumps(merged), "u": user_id, "now": datetime.now(timezone.utc).replace(tzinfo=None)},
        )
    _cache = None
    return merged


def mask_secret(secret: str | None) -> str:
    """Che API key khi trả về cho giao diện: chỉ giữ vài ký tự đầu và 4 ký tự cuối."""
    raw = (secret or "").strip()
    if not raw:
        return ""
    if len(raw) <= 8:
        return "••••" + raw[-2:]
    prefix = raw[:6]
    suffix = raw[-4:]
    return f"{prefix}••••{suffix}"


def _clean_reasoning(value: Any) -> str:
    cleaned = str(value or "").strip().lower()
    return cleaned if cleaned in REASONING_LEVELS else ""


def _clean_timeout(value: Any, fallback: float = 60.0) -> float:
    try:
        num = float(value)
        return max(5.0, min(300.0, num))
    except (TypeError, ValueError):
        return fallback


def llm_defaults(s: Settings | None = None) -> dict[str, Any]:
    """Đọc cấu hình LLM gốc từ file .env / biến môi trường."""
    base = s or Settings()  # type: ignore[call-arg]
    return {
        "llm_base_url": normalize_openai_base_url(base.llm_base_url),
        "proxy_api_key": base.proxy_api_key.strip(),
        "gemini_base_url": normalize_openai_base_url(base.gemini_base_url),
        "gemini_api_key": base.gemini_api_key.strip(),
        "llm_model_chat": base.llm_model_chat.strip(),
        "llm_model_fast": base.llm_model_fast.strip(),
        "llm_model_fallbacks": ",".join(split_list(base.llm_model_fallbacks)),
        "llm_reasoning_chat": _clean_reasoning(base.llm_reasoning_chat),
        "llm_reasoning_fast": _clean_reasoning(base.llm_reasoning_fast),
        "llm_timeout_seconds": _clean_timeout(base.llm_timeout_seconds, 60.0),
        "presets": [],
    }


def _normalize_preset(item: dict[str, Any]) -> dict[str, Any] | None:
    name = str(item.get("name") or "").strip()
    if not name:
        return None
    return {
        "id": str(item.get("id") or uuid.uuid4().hex[:10]).strip(),
        "name": name[:80],
        "llm_base_url": normalize_openai_base_url(str(item.get("llm_base_url") or "")),
        "proxy_api_key": str(item.get("proxy_api_key") or "").strip(),
        "gemini_base_url": normalize_openai_base_url(str(item.get("gemini_base_url") or "")),
        "gemini_api_key": str(item.get("gemini_api_key") or "").strip(),
        "llm_model_chat": str(item.get("llm_model_chat") or "").strip(),
        "llm_model_fast": str(item.get("llm_model_fast") or "").strip(),
        "llm_model_fallbacks": ",".join(split_list(str(item.get("llm_model_fallbacks") or ""))),
        "llm_reasoning_chat": _clean_reasoning(item.get("llm_reasoning_chat")),
        "llm_reasoning_fast": _clean_reasoning(item.get("llm_reasoning_fast")),
        "llm_timeout_seconds": _clean_timeout(item.get("llm_timeout_seconds"), 60.0),
    }


def merge_llm_config(stored: Any, base: dict[str, Any] | None = None) -> dict[str, Any]:
    """Gộp dữ liệu lưu trong System_Settings vào cấu hình mặc định từ .env."""
    values = dict(base or llm_defaults())
    if isinstance(stored, str):
        try:
            stored = json.loads(stored)
        except Exception:  # noqa: BLE001
            stored = None
    if not isinstance(stored, dict):
        return values

    if "llm_base_url" in stored and isinstance(stored["llm_base_url"], str):
        values["llm_base_url"] = normalize_openai_base_url(stored["llm_base_url"]) or values["llm_base_url"]
    if "proxy_api_key" in stored and isinstance(stored["proxy_api_key"], str):
        values["proxy_api_key"] = stored["proxy_api_key"].strip()
    if "gemini_base_url" in stored and isinstance(stored["gemini_base_url"], str):
        values["gemini_base_url"] = normalize_openai_base_url(stored["gemini_base_url"]) or values["gemini_base_url"]
    if "gemini_api_key" in stored and isinstance(stored["gemini_api_key"], str):
        values["gemini_api_key"] = stored["gemini_api_key"].strip()
    if "llm_model_chat" in stored and isinstance(stored["llm_model_chat"], str):
        values["llm_model_chat"] = stored["llm_model_chat"].strip()
    if "llm_model_fast" in stored and isinstance(stored["llm_model_fast"], str):
        values["llm_model_fast"] = stored["llm_model_fast"].strip()
    if "llm_model_fallbacks" in stored and isinstance(stored["llm_model_fallbacks"], str):
        values["llm_model_fallbacks"] = ",".join(split_list(stored["llm_model_fallbacks"]))
    if "llm_reasoning_chat" in stored:
        values["llm_reasoning_chat"] = _clean_reasoning(stored["llm_reasoning_chat"])
    if "llm_reasoning_fast" in stored:
        values["llm_reasoning_fast"] = _clean_reasoning(stored["llm_reasoning_fast"])
    if "llm_timeout_seconds" in stored:
        values["llm_timeout_seconds"] = _clean_timeout(stored["llm_timeout_seconds"], values["llm_timeout_seconds"])

    raw_presets = stored.get("presets")
    if isinstance(raw_presets, list):
        presets: list[dict[str, Any]] = []
        for item in raw_presets:
            if isinstance(item, dict):
                norm = _normalize_preset(item)
                if norm:
                    presets.append(norm)
        values["presets"] = presets
    return values


def _resolve_secret(current: str, new_value: str | None, clear: bool = False) -> str:
    if clear:
        return ""
    if new_value is None:
        return current
    cleaned = new_value.strip()
    if not cleaned or "••••" in cleaned or cleaned == mask_secret(current):
        return current
    return cleaned


def apply_llm_updates(current: dict[str, Any], updates: dict[str, Any]) -> dict[str, Any]:
    """Áp dụng bản cập nhật từ giao diện Admin (giữ nguyên API key cũ nếu không nhập key mới)."""
    nxt = dict(current)
    if updates.get("llm_base_url") is not None:
        nxt["llm_base_url"] = normalize_openai_base_url(str(updates["llm_base_url"])) or nxt["llm_base_url"]
    nxt["proxy_api_key"] = _resolve_secret(
        nxt.get("proxy_api_key", ""),
        updates.get("proxy_api_key"),
        bool(updates.get("clear_proxy_api_key")),
    )
    if updates.get("gemini_base_url") is not None:
        nxt["gemini_base_url"] = normalize_openai_base_url(str(updates["gemini_base_url"])) or nxt["gemini_base_url"]
    nxt["gemini_api_key"] = _resolve_secret(
        nxt.get("gemini_api_key", ""),
        updates.get("gemini_api_key"),
        bool(updates.get("clear_gemini_api_key")),
    )
    if updates.get("llm_model_chat") is not None:
        nxt["llm_model_chat"] = str(updates["llm_model_chat"]).strip()
    if updates.get("llm_model_fast") is not None:
        nxt["llm_model_fast"] = str(updates["llm_model_fast"]).strip()
    if updates.get("llm_model_fallbacks") is not None:
        nxt["llm_model_fallbacks"] = ",".join(split_list(str(updates["llm_model_fallbacks"])))
    if updates.get("llm_reasoning_chat") is not None:
        nxt["llm_reasoning_chat"] = _clean_reasoning(updates["llm_reasoning_chat"])
    if updates.get("llm_reasoning_fast") is not None:
        nxt["llm_reasoning_fast"] = _clean_reasoning(updates["llm_reasoning_fast"])
    if updates.get("llm_timeout_seconds") is not None:
        nxt["llm_timeout_seconds"] = _clean_timeout(updates["llm_timeout_seconds"], nxt.get("llm_timeout_seconds", 60.0))
    return nxt


def public_llm_config(config: dict[str, Any], *, has_custom_override: bool = False) -> dict[str, Any]:
    """Dữ liệu trả về cho Admin UI: che toàn bộ khóa bí mật, kèm trạng thái trực tiếp của LLMClient."""
    presets_out: list[dict[str, Any]] = []
    for preset in config.get("presets", []):
        if not isinstance(preset, dict):
            continue
        presets_out.append({
            "id": preset.get("id", ""),
            "name": preset.get("name", ""),
            "llm_base_url": preset.get("llm_base_url", ""),
            "proxy_api_key_masked": mask_secret(preset.get("proxy_api_key", "")),
            "has_proxy_api_key": bool(preset.get("proxy_api_key")),
            "gemini_base_url": preset.get("gemini_base_url", ""),
            "gemini_api_key_masked": mask_secret(preset.get("gemini_api_key", "")),
            "has_gemini_api_key": bool(preset.get("gemini_api_key")),
            "llm_model_chat": preset.get("llm_model_chat", ""),
            "llm_model_fast": preset.get("llm_model_fast", ""),
            "llm_model_fallbacks": preset.get("llm_model_fallbacks", ""),
            "llm_reasoning_chat": preset.get("llm_reasoning_chat", ""),
            "llm_reasoning_fast": preset.get("llm_reasoning_fast", ""),
            "llm_timeout_seconds": preset.get("llm_timeout_seconds", 60.0),
        })
    return {
        "llm_base_url": config.get("llm_base_url", ""),
        "proxy_api_key_masked": mask_secret(config.get("proxy_api_key", "")),
        "has_proxy_api_key": bool(config.get("proxy_api_key")),
        "gemini_base_url": config.get("gemini_base_url", ""),
        "gemini_api_key_masked": mask_secret(config.get("gemini_api_key", "")),
        "has_gemini_api_key": bool(config.get("gemini_api_key")),
        "llm_model_chat": config.get("llm_model_chat", ""),
        "llm_model_fast": config.get("llm_model_fast", ""),
        "llm_model_fallbacks": config.get("llm_model_fallbacks", ""),
        "llm_reasoning_chat": config.get("llm_reasoning_chat", ""),
        "llm_reasoning_fast": config.get("llm_reasoning_fast", ""),
        "llm_timeout_seconds": config.get("llm_timeout_seconds", 60.0),
        "presets": presets_out,
        "has_custom_override": has_custom_override,
        "status": llm().status(),
    }


def _sync_to_env_file(config: dict[str, Any]) -> bool:
    """Ghi đồng bộ cấu hình LLM vào services/ai-service/.env nếu file tồn tại và có quyền ghi."""
    try:
        if not SERVICE_ENV_FILE.exists():
            return False
        env_updates: dict[str, str] = {}
        for field_name, env_key in ENV_FIELD_MAP.items():
            if field_name in config and config[field_name] is not None:
                val = config[field_name]
                if field_name == "llm_timeout_seconds":
                    env_updates[env_key] = str(int(val) if float(val).is_integer() else val)
                else:
                    env_updates[env_key] = str(val)
        current_text = SERVICE_ENV_FILE.read_text(encoding="utf-8")
        SERVICE_ENV_FILE.write_text(update_env_text(current_text, env_updates, anchor="LLM_MODEL_FAST"), encoding="utf-8")
        return True
    except Exception as exc:  # noqa: BLE001 - container read-only vẫn hoạt động bình thường nhờ DB
        log.warning("Không ghi được %s (dùng cấu hình trong DB): %s", SERVICE_ENV_FILE, exc)
        return False


async def load_llm_config(*, force_db: bool = False) -> tuple[dict[str, Any], bool]:
    """Đọc cấu hình LLM đang có hiệu lực (ưu tiên bản lưu trong System_Settings, dự phòng .env)."""
    global _llm_cache
    if _llm_cache is not None and not force_db:
        return _llm_cache
    stored = None
    try:
        async with connect() as conn:
            stored = (await conn.execute(text("SELECT value FROM system_settings WHERE key = :k"), {"k": LLM_CONFIG_KEY})).scalar()
    except Exception:  # noqa: BLE001
        stored = None
    has_override = stored is not None
    merged = merge_llm_config(stored)
    if has_override:
        set_runtime_overrides(merged)
    _llm_cache = (merged, has_override)
    return _llm_cache


async def _persist_llm_config(config: dict[str, Any], user_id: str, *, sync_env: bool = True) -> dict[str, Any]:
    global _llm_cache
    async with transaction() as conn:
        await conn.execute(
            text(
                """
                INSERT INTO system_settings (key, value, updated_by, updated_at) VALUES (:k, CAST(:v AS jsonb), :u, :now)
                ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at
                """
            ),
            {"k": LLM_CONFIG_KEY, "v": json.dumps(config), "u": user_id, "now": datetime.now(timezone.utc).replace(tzinfo=None)},
        )
    if sync_env:
        _sync_to_env_file(config)
    set_runtime_overrides(config)
    _llm_cache = (config, True)
    return config


async def save_llm_config(updates: dict[str, Any], user_id: str, *, sync_env: bool = True) -> dict[str, Any]:
    current, _ = await load_llm_config()
    merged = apply_llm_updates(current, updates)
    return await _persist_llm_config(merged, user_id, sync_env=sync_env)


async def save_llm_preset(preset_data: dict[str, Any], user_id: str) -> dict[str, Any]:
    """Lưu hoặc cập nhật một Preset cấu hình LLM (nếu không nhập key mới thì lấy từ preset cũ hoặc cấu hình đang chạy)."""
    current, _ = await load_llm_config()
    presets = list(current.get("presets", []))
    preset_id = str(preset_data.get("id") or "").strip()
    existing = next((p for p in presets if p.get("id") == preset_id), None) if preset_id else None
    base_source = existing or current

    candidate = {
        "id": existing["id"] if existing else (preset_id or uuid.uuid4().hex[:10]),
        "name": str(preset_data.get("name") or "").strip(),
        "llm_base_url": preset_data.get("llm_base_url") if preset_data.get("llm_base_url") is not None else base_source.get("llm_base_url", ""),
        "proxy_api_key": _resolve_secret(
            base_source.get("proxy_api_key", ""),
            preset_data.get("proxy_api_key"),
            bool(preset_data.get("clear_proxy_api_key")),
        ),
        "gemini_base_url": preset_data.get("gemini_base_url") if preset_data.get("gemini_base_url") is not None else base_source.get("gemini_base_url", ""),
        "gemini_api_key": _resolve_secret(
            base_source.get("gemini_api_key", ""),
            preset_data.get("gemini_api_key"),
            bool(preset_data.get("clear_gemini_api_key")),
        ),
        "llm_model_chat": preset_data.get("llm_model_chat") if preset_data.get("llm_model_chat") is not None else base_source.get("llm_model_chat", ""),
        "llm_model_fast": preset_data.get("llm_model_fast") if preset_data.get("llm_model_fast") is not None else base_source.get("llm_model_fast", ""),
        "llm_model_fallbacks": preset_data.get("llm_model_fallbacks") if preset_data.get("llm_model_fallbacks") is not None else base_source.get("llm_model_fallbacks", ""),
        "llm_reasoning_chat": preset_data.get("llm_reasoning_chat") if preset_data.get("llm_reasoning_chat") is not None else base_source.get("llm_reasoning_chat", ""),
        "llm_reasoning_fast": preset_data.get("llm_reasoning_fast") if preset_data.get("llm_reasoning_fast") is not None else base_source.get("llm_reasoning_fast", ""),
        "llm_timeout_seconds": preset_data.get("llm_timeout_seconds") if preset_data.get("llm_timeout_seconds") is not None else base_source.get("llm_timeout_seconds", 60.0),
    }
    norm = _normalize_preset(candidate)
    if not norm:
        raise ValueError("Tên cấu hình lưu sẵn (Preset) không được để trống.")

    if existing:
        presets = [norm if p.get("id") == norm["id"] else p for p in presets]
    else:
        presets.append(norm)

    updated = {**current, "presets": presets}
    return await _persist_llm_config(updated, user_id, sync_env=False)


async def delete_llm_preset(preset_id: str, user_id: str) -> dict[str, Any]:
    current, _ = await load_llm_config()
    presets = [p for p in current.get("presets", []) if p.get("id") != preset_id]
    updated = {**current, "presets": presets}
    return await _persist_llm_config(updated, user_id, sync_env=False)


async def activate_llm_preset(preset_id: str, user_id: str, *, sync_env: bool = True) -> dict[str, Any]:
    current, _ = await load_llm_config()
    preset = next((p for p in current.get("presets", []) if p.get("id") == preset_id), None)
    if not preset:
        raise KeyError("Không tìm thấy cấu hình Preset này.")
    updated = dict(current)
    for key in ENV_FIELD_MAP:
        if key in preset:
            updated[key] = preset[key]
    return await _persist_llm_config(updated, user_id, sync_env=sync_env)


async def reset_llm_config(user_id: str) -> dict[str, Any]:
    """Xóa cấu hình ghi đè trong DB (giữ lại danh sách presets nếu có) và nạp lại giá trị từ file .env."""
    global _llm_cache
    current, _ = await load_llm_config()
    presets = list(current.get("presets", []))
    base = llm_defaults()
    base["presets"] = presets
    async with transaction() as conn:
        if presets:
            await conn.execute(
                text(
                    """
                    INSERT INTO system_settings (key, value, updated_by, updated_at) VALUES (:k, CAST(:v AS jsonb), :u, :now)
                    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = EXCLUDED.updated_at
                    """
                ),
                {"k": LLM_CONFIG_KEY, "v": json.dumps(base), "u": user_id, "now": datetime.now(timezone.utc).replace(tzinfo=None)},
            )
        else:
            await conn.execute(text("DELETE FROM system_settings WHERE key = :k"), {"k": LLM_CONFIG_KEY})
    set_runtime_overrides(None)
    _llm_cache = (base, False)
    return base
