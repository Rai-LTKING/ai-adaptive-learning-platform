"""Thống kê và cấu hình AI / LLM cho Admin.

GET  /api/ai/admin/stats?days=14                  số lượt / ngày theo chức năng, token, tỷ lệ lỗi, độ trễ TB, đánh giá 👍/👎,
                                                  tác vụ sinh nội dung, mức dùng theo khóa, hạn mức và cấu hình LLM hiện tại
GET  /api/ai/admin/settings                       hạn mức / ngày hiện tại + cấu hình LLM
PUT  /api/ai/admin/settings                       {tutor_daily_limit, generate_daily_limit}
GET  /api/ai/admin/llm                            cấu hình LLM đang chạy (đã che API key) + danh sách Preset dự phòng
PUT  /api/ai/admin/llm                            cập nhật trực tiếp Base URL, API Key, Model, Reasoning, Timeout (hot-reload)
POST /api/ai/admin/llm/reset                      khôi phục cấu hình LLM về mặc định của file .env
POST /api/ai/admin/llm/models                     lấy danh sách model khả dụng từ Proxy / Gemini (hỗ trợ thử với cấu hình nháp)
POST /api/ai/admin/llm/test                       gửi câu hỏi kiểm tra kết nối LLM trực tiếp (hỗ trợ cấu hình nháp trước khi lưu)
POST /api/ai/admin/llm/presets                    lưu / cập nhật một Preset cấu hình máy chủ LLM dự phòng
POST /api/ai/admin/llm/presets/{preset_id}/activate  kích hoạt nhanh một Preset dự phòng chỉ với 1 cú nhấp
DELETE /api/ai/admin/llm/presets/{preset_id}      xóa một Preset dự phòng
GET  /api/ai/admin/reindex                        tiến độ lượt lập chỉ mục + số đoạn đã có trong kho vector
POST /api/ai/admin/reindex                        lập chỉ mục lại toàn bộ tài liệu + nội dung bài (chạy nền)
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import text

from ..config import LLMRole, split_list
from ..db import connect
from ..deps.auth import CurrentUser, current_user
from ..llm.client import LLMClient, LLMUnavailableError, effective_settings
from ..rag import reindex
from ..state import ModelState
from ..system_settings import (
    activate_llm_preset,
    ai_limits,
    apply_llm_updates,
    defaults,
    delete_llm_preset,
    load_llm_config,
    public_llm_config,
    reset_llm_config,
    save_ai_limits,
    save_llm_config,
    save_llm_preset,
)

router = APIRouter(prefix="/api/ai/admin", tags=["admin"])
ERROR_STATUSES = ("ERROR", "INVALID")

VARIANT_WARNINGS = {
    "-search": "Tự tìm Google Search -> AI Tutor có thể trả lời ngoài tài liệu môn học",
    "假流式-": "Bản giả streaming của proxy (dồn cả câu trả lời rồi mới gửi)",
    "抗截断-": "Bản chống cắt cụt của proxy (hữu ích khi câu trả lời dài)",
    "-nothinking": "Tắt suy nghĩ hoàn toàn (nhanh hơn nhưng có thể giảm độ sâu)",
    "-maxthinking": "Suy nghĩ tối đa (chậm và tốn token hơn)",
}


def model_warnings(model: str) -> list[str]:
    return [msg for marker, msg in VARIANT_WARNINGS.items() if marker in model]


def require_admin(user: CurrentUser = Depends(current_user)) -> CurrentUser:
    if user.role != "ADMIN":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Chỉ quản trị viên được cấu hình và xem thống kê AI.")
    return user


class LimitsBody(BaseModel):
    tutor_daily_limit: int = Field(ge=1, le=1000)
    generate_daily_limit: int = Field(ge=1, le=1000)


class LlmConfigUpdateBody(BaseModel):
    llm_base_url: str | None = Field(default=None, max_length=500)
    proxy_api_key: str | None = Field(default=None, max_length=500)
    clear_proxy_api_key: bool = False
    gemini_base_url: str | None = Field(default=None, max_length=500)
    gemini_api_key: str | None = Field(default=None, max_length=500)
    clear_gemini_api_key: bool = False
    llm_model_chat: str | None = Field(default=None, max_length=200)
    llm_model_fast: str | None = Field(default=None, max_length=200)
    llm_model_fallbacks: str | None = Field(default=None, max_length=1000)
    llm_reasoning_chat: str | None = Field(default=None, max_length=20)
    llm_reasoning_fast: str | None = Field(default=None, max_length=20)
    llm_timeout_seconds: float | None = Field(default=None, ge=5, le=300)
    sync_env: bool = True


class LlmTestBody(LlmConfigUpdateBody):
    role: Literal["chat", "fast"] = "chat"
    prompt: str = Field(default="Trả lời đúng 1 câu ngắn gọn bằng tiếng Việt: Hệ thống LMS thích ứng là gì?", min_length=1, max_length=500)


class LlmPresetBody(LlmConfigUpdateBody):
    id: str | None = Field(default=None, max_length=64)
    name: str = Field(min_length=1, max_length=80)


def rate(part: int, total: int) -> float | None:
    return round(part / total, 4) if total else None


@router.get("/stats")
async def stats(days: int = Query(14, ge=1, le=90), _admin: CurrentUser = Depends(require_admin)) -> dict:
    since = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=days)
    params = {"since": since, "errors": list(ERROR_STATUSES)}
    async with connect() as conn:
        daily = (await conn.execute(
            text(
                """
                SELECT to_char(date_trunc('day', created_at + interval '7 hours'), 'YYYY-MM-DD') AS day, feature, COUNT(*) AS calls,
                       COUNT(*) FILTER (WHERE status = ANY(:errors)) AS errors
                FROM ai_usage_logs WHERE created_at >= :since GROUP BY 1, 2 ORDER BY 1, 2
                """
            ),
            params,
        )).mappings().all()
        features = (await conn.execute(
            text(
                """
                SELECT feature, COUNT(*) AS calls, COALESCE(SUM(prompt_tokens), 0) AS prompt_tokens,
                       COALESCE(SUM(completion_tokens), 0) AS completion_tokens,
                       COUNT(*) FILTER (WHERE status = ANY(:errors)) AS errors, ROUND(AVG(latency_ms)) AS avg_latency_ms,
                       COUNT(DISTINCT user_id) AS users
                FROM ai_usage_logs WHERE created_at >= :since GROUP BY feature ORDER BY calls DESC
                """
            ),
            params,
        )).mappings().all()
        feedback = (await conn.execute(
            text(
                """
                SELECT COUNT(*) FILTER (WHERE feedback = 1) AS up, COUNT(*) FILTER (WHERE feedback = -1) AS down,
                       COUNT(*) FILTER (WHERE sender::text <> 'USER') AS answers
                FROM ai_tutor_messages WHERE created_at >= :since
                """
            ),
            params,
        )).mappings().first()
        generation = (await conn.execute(
            text("SELECT kind, status, COUNT(*) AS n FROM ai_generated_contents WHERE created_at >= :since GROUP BY 1, 2 ORDER BY 1, 2"),
            params,
        )).mappings().all()
        courses = (await conn.execute(
            text(
                """
                SELECT c.id, c.title, c.course_code, c.ai_enabled, COUNT(l.id) AS calls,
                       COUNT(l.id) FILTER (WHERE l.status = ANY(:errors)) AS errors
                FROM courses c LEFT JOIN ai_usage_logs l ON l.course_id = c.id AND l.created_at >= :since
                WHERE c.deleted_at IS NULL
                GROUP BY c.id ORDER BY calls DESC, c.title LIMIT 50
                """
            ),
            params,
        )).mappings().all()
    total_calls = sum(int(row["calls"]) for row in features)
    total_errors = sum(int(row["errors"]) for row in features)
    up, down = int(feedback["up"] or 0), int(feedback["down"] or 0)
    llm_cfg, has_override = await load_llm_config()
    return {"success": True, "data": {
        "days": days,
        "summary": {
            "calls": total_calls,
            "errors": total_errors,
            "error_rate": rate(total_errors, total_calls),
            "prompt_tokens": sum(int(row["prompt_tokens"]) for row in features),
            "completion_tokens": sum(int(row["completion_tokens"]) for row in features),
            "feedback_up": up,
            "feedback_down": down,
            "satisfaction": rate(up, up + down),
            "tutor_answers": int(feedback["answers"] or 0),
        },
        "features": [{**dict(row), "error_rate": rate(int(row["errors"]), int(row["calls"]))} for row in features],
        "daily": [dict(row) for row in daily],
        "generation": [dict(row) for row in generation],
        "courses": [dict(row) for row in courses],
        "limits": await ai_limits(),
        "llm": public_llm_config(llm_cfg, has_custom_override=has_override),
    }}


@router.get("/settings")
async def get_settings_route(_admin: CurrentUser = Depends(require_admin)) -> dict:
    llm_cfg, has_override = await load_llm_config()
    return {
        "success": True,
        "data": {
            "limits": await ai_limits(),
            "defaults": defaults(),
            "llm": public_llm_config(llm_cfg, has_custom_override=has_override),
        },
    }


@router.put("/settings")
async def put_settings(body: LimitsBody, admin: CurrentUser = Depends(require_admin)) -> dict:
    return {"success": True, "data": {"limits": await save_ai_limits(body.model_dump(), admin.id)}}


@router.get("/llm")
async def get_llm_config_route(_admin: CurrentUser = Depends(require_admin)) -> dict:
    llm_cfg, has_override = await load_llm_config(force_db=True)
    return {"success": True, "data": {"llm": public_llm_config(llm_cfg, has_custom_override=has_override)}}


@router.put("/llm")
async def update_llm_config_route(body: LlmConfigUpdateBody, admin: CurrentUser = Depends(require_admin)) -> dict:
    saved = await save_llm_config(body.model_dump(exclude={"sync_env"}), admin.id, sync_env=body.sync_env)
    return {
        "success": True,
        "message": "Đã lưu và nạp nóng cấu hình LLM. Các lượt gọi AI kế tiếp áp dụng ngay lập tức.",
        "data": {"llm": public_llm_config(saved, has_custom_override=True)},
    }


@router.post("/llm/reset")
async def reset_llm_config_route(admin: CurrentUser = Depends(require_admin)) -> dict:
    reset_cfg = await reset_llm_config(admin.id)
    return {
        "success": True,
        "message": "Đã khôi phục cấu hình LLM về mặc định từ file .env.",
        "data": {"llm": public_llm_config(reset_cfg, has_custom_override=False)},
    }


async def _client_for_draft(draft: LlmConfigUpdateBody | None) -> tuple[LLMClient, dict[str, str]]:
    current, _ = await load_llm_config()
    merged = apply_llm_updates(current, draft.model_dump(exclude={"sync_env"}) if draft else {})
    client = LLMClient(effective_settings(overrides=merged))
    return client, merged


@router.post("/llm/models")
async def discover_llm_models_route(body: LlmConfigUpdateBody | None = None, _admin: CurrentUser = Depends(require_admin)) -> dict:
    client, _ = await _client_for_draft(body)
    if not client.providers:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Chưa có API Key (PROXY_API_KEY hoặc GEMINI_API_KEY) để truy vấn danh sách model.")
    raw = await client.list_models()
    providers: dict[str, list[str]] = {}
    errors: dict[str, str] = {}
    warnings: dict[str, list[str]] = {}
    for provider_name, models in raw.items():
        if isinstance(models, list):
            providers[provider_name] = models
            for m in models:
                w = model_warnings(m)
                if w:
                    warnings[m] = w
        else:
            providers[provider_name] = []
            errors[provider_name] = str(models)
    return {
        "success": True,
        "data": {
            "providers": providers,
            "errors": errors,
            "warnings": warnings,
        },
    }


@router.post("/llm/test")
async def test_llm_connection_route(body: LlmTestBody, _admin: CurrentUser = Depends(require_admin)) -> dict:
    client, merged = await _client_for_draft(body)
    role: LLMRole = body.role
    models = client.settings.models_for(role)
    if not client.providers:
        return {
            "success": True,
            "data": {
                "ok": False,
                "role": role,
                "error": "Chưa cấu hình API Key cho bất kỳ Provider nào (PROXY_API_KEY / GEMINI_API_KEY).",
            },
        }
    if not models:
        return {
            "success": True,
            "data": {
                "ok": False,
                "role": role,
                "error": "Chưa chọn tên Model chính (LLM_MODEL_CHAT).",
            },
        }
    try:
        result = await client.chat(
            [{"role": "user", "content": body.prompt}],
            role=role,
            temperature=0.2,
            max_tokens=220,
        )
        all_configured = [merged.get("llm_model_chat", ""), merged.get("llm_model_fast", ""), *split_list(merged.get("llm_model_fallbacks", ""))]
        active_warnings = {m: model_warnings(m) for m in all_configured if m and model_warnings(m)}
        return {
            "success": True,
            "data": {
                "ok": True,
                "role": role,
                "provider": result.provider,
                "model": result.model,
                "latency_ms": result.latency_ms,
                "fallback_used": result.fallback_used,
                "truncated": result.truncated,
                "reply": result.content.strip(),
                "warnings": active_warnings,
            },
        }
    except LLMUnavailableError as exc:
        return {
            "success": True,
            "data": {
                "ok": False,
                "role": role,
                "error": str(exc),
            },
        }


@router.post("/llm/presets")
async def save_llm_preset_route(body: LlmPresetBody, admin: CurrentUser = Depends(require_admin)) -> dict:
    try:
        saved = await save_llm_preset(body.model_dump(), admin.id)
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
    return {
        "success": True,
        "message": f"Đã lưu cấu hình dự phòng '{body.name}'.",
        "data": {"llm": public_llm_config(saved, has_custom_override=True)},
    }


@router.post("/llm/presets/{preset_id}/activate")
async def activate_llm_preset_route(preset_id: str, admin: CurrentUser = Depends(require_admin)) -> dict:
    try:
        saved = await activate_llm_preset(preset_id, admin.id)
    except KeyError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(exc)) from exc
    return {
        "success": True,
        "message": "Đã chuyển sang cấu hình Preset đã chọn và nạp nóng ngay lập tức.",
        "data": {"llm": public_llm_config(saved, has_custom_override=True)},
    }


@router.delete("/llm/presets/{preset_id}")
async def delete_llm_preset_route(preset_id: str, admin: CurrentUser = Depends(require_admin)) -> dict:
    saved = await delete_llm_preset(preset_id, admin.id)
    return {
        "success": True,
        "message": "Đã xóa Preset cấu hình LLM.",
        "data": {"llm": public_llm_config(saved, has_custom_override=True)},
    }


async def _indexed_chunks() -> dict:
    async with connect() as conn:
        row = (await conn.execute(text(
            "SELECT COUNT(*) AS chunks, COUNT(DISTINCT course_id) AS courses FROM vector_store_chunks v "
            "JOIN courses c ON c.id = v.course_id WHERE c.deleted_at IS NULL"
        ))).mappings().one()
    return {"chunks": int(row["chunks"]), "courses": int(row["courses"])}


@router.get("/reindex")
async def reindex_status(_admin: CurrentUser = Depends(require_admin)) -> dict:
    return {"success": True, "data": {**reindex.status(), "indexed": await _indexed_chunks()}}


@router.post("/reindex")
async def reindex_start(_admin: CurrentUser = Depends(require_admin)) -> dict:
    if not ModelState.ready.is_set():
        raise HTTPException(503, "Model embedding chưa sẵn sàng, vui lòng thử lại sau ít phút.")
    started = await reindex.start()
    if started is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Đang có một lượt lập chỉ mục chạy, vui lòng chờ xong.")
    return {"success": True, "data": {**started, **reindex.status()}, "message": "Đang lập chỉ mục lại ở chế độ nền."}
