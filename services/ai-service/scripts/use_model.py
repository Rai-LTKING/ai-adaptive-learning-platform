"""Xem / đổi model LLM của ai-service (ghi vào services/ai-service/.env).

Service đang chạy tự nạp lại cấu hình ở request kế tiếp, không cần khởi động lại.

Ví dụ (từ thư mục gốc):
    npm run ai:model                                         # model hiện tại + danh sách model của proxy
    npm run ai:model -- gemini-3.8-flash                     # đổi model chính (AI Tutor, tóm tắt, sinh quiz)
    npm run ai:model -- --fast gemini-3.8-flash              # model cho tác vụ phụ
    npm run ai:model -- --fallbacks gemini-3-flash-preview,gemini-2.5-pro
    npm run ai:model -- --reasoning low --fast-reasoning none
    npm run ai:model -- gemini-3.8-flash --test              # đổi rồi gửi thử 1 câu hỏi
"""

from __future__ import annotations

import argparse
import asyncio
import difflib
import sys

from app.config import REASONING_LEVELS, SERVICE_ENV_FILE, Settings, split_list
from app.envfile import update_env_text
from app.llm.client import LLMClient, LLMUnavailableError

# Biến thể đặc thù của proxy gcli: dùng được nhưng không hợp với RAG / có hành vi khác.
VARIANT_WARNINGS = {
    "-search": "tự tìm Google Search -> AI Tutor có thể trả lời ngoài tài liệu môn học (sai nghiệp vụ RAG)",
    "假流式-": "bản 'giả streaming' của proxy (dồn cả câu trả lời rồi mới gửi), chỉ dùng khi client không hỗ trợ streaming",
    "抗截断-": "bản 'chống cắt cụt' của proxy, dùng khi câu trả lời dài hay bị cắt",
    "-nothinking": "tắt suy nghĩ hoàn toàn (nhanh hơn nhưng có thể kém chính xác)",
    "-maxthinking": "suy nghĩ tối đa (chậm, tốn lượt)",
    "-cache": "bản có cache ngữ cảnh của proxy",
}


# Biến thể bị chặn (cần --force): trái nghiệp vụ "chỉ trả lời theo tài liệu môn học".
BLOCKING_MARKERS = ("-search",)


def warnings_for(model: str) -> list[str]:
    return [message for marker, message in VARIANT_WARNINGS.items() if marker in model]


def is_blocked(model: str) -> bool:
    return any(marker in model for marker in BLOCKING_MARKERS)


def show(settings: Settings) -> None:
    print("Model hiện tại (services/ai-service/.env):")
    print(f"  chat (AI Tutor, tóm tắt, sinh quiz) : {settings.llm_model_chat or '(chưa đặt)'}  reasoning={settings.reasoning_for('chat') or 'mặc định'}")
    print(f"  fast (tác vụ phụ)                   : {settings.llm_model_fast or '(dùng model chat)'}  reasoning={settings.reasoning_for('fast') or 'mặc định'}")
    print(f"  dự phòng                            : {', '.join(split_list(settings.llm_model_fallbacks)) or '(không có)'}")


async def available_models(client: LLMClient) -> dict[str, list[str]]:
    result: dict[str, list[str]] = {}
    for provider, models in (await client.list_models()).items():
        if isinstance(models, list):
            result[provider] = models
        else:
            print(f"  [{provider}] không lấy được danh sách model: {models}")
    return result


def validate(names: list[str], catalog: dict[str, list[str]], force: bool) -> bool:
    known = {model for models in catalog.values() for model in models}
    ok = True
    for name in names:
        for warning in warnings_for(name):
            print(f"  ⚠ {name}: {warning}")
        if is_blocked(name):
            print(f"  ✗ '{name}' bị chặn cho ai-service (dùng --force nếu thật sự muốn).")
            ok = False
        if known and name not in known:
            suggestions = difflib.get_close_matches(name, sorted(known), n=3)
            print(f"  ✗ '{name}' không có trong danh sách model của provider." + (f" Ý bạn là: {', '.join(suggestions)}?" if suggestions else ""))
            ok = False
    if not ok and force:
        print("  --force: vẫn ghi cấu hình.")
        return True
    return ok


async def main() -> int:
    parser = argparse.ArgumentParser(description="Xem / đổi model LLM của ai-service")
    parser.add_argument("model", nargs="?", help="model chính (LLM_MODEL_CHAT)")
    parser.add_argument("--fast", help="model cho tác vụ phụ (LLM_MODEL_FAST); 'same' = dùng model chính")
    parser.add_argument("--fallbacks", help="danh sách model dự phòng, cách nhau dấu phẩy; 'none' = bỏ")
    parser.add_argument("--reasoning", choices=[*REASONING_LEVELS, "default"], help="mức suy nghĩ cho model chính")
    parser.add_argument("--fast-reasoning", choices=[*REASONING_LEVELS, "default"], help="mức suy nghĩ cho tác vụ phụ")
    parser.add_argument("--force", action="store_true", help="ghi kể cả khi model không có trong danh sách")
    parser.add_argument("--test", action="store_true", help="gửi thử 1 câu hỏi sau khi đổi")
    args = parser.parse_args()

    settings = Settings()  # type: ignore[call-arg]
    client = LLMClient(settings)
    if not client.providers:
        print("Chưa có PROXY_API_KEY / GEMINI_API_KEY trong services/ai-service/.env.")
        return 1

    updates: dict[str, str] = {}
    if args.model:
        updates["LLM_MODEL_CHAT"] = args.model
    if args.fast:
        updates["LLM_MODEL_FAST"] = "" if args.fast == "same" else args.fast
    if args.fallbacks:
        updates["LLM_MODEL_FALLBACKS"] = "" if args.fallbacks == "none" else ",".join(split_list(args.fallbacks))
    if args.reasoning:
        updates["LLM_REASONING_CHAT"] = "" if args.reasoning == "default" else args.reasoning
    if args.fast_reasoning:
        updates["LLM_REASONING_FAST"] = "" if args.fast_reasoning == "default" else args.fast_reasoning

    catalog = await available_models(client)
    if not updates:
        show(settings)
        for provider, models in catalog.items():
            print(f"\nModel của [{provider}] ({len(models)}):")
            for model in models:
                notes = warnings_for(model)
                print(f"  {model}" + (f"   ⚠ {notes[0]}" if notes else ""))
        return 0

    names = [v for k, v in updates.items() if k.startswith("LLM_MODEL_CHAT") or k == "LLM_MODEL_FAST"]
    names += split_list(updates.get("LLM_MODEL_FALLBACKS", ""))
    if not validate([n for n in names if n], catalog, args.force):
        print("Chưa ghi gì. Kiểm tra lại tên model (hoặc dùng --force).")
        return 1

    text = SERVICE_ENV_FILE.read_text(encoding="utf-8") if SERVICE_ENV_FILE.exists() else ""
    SERVICE_ENV_FILE.write_text(update_env_text(text, updates, anchor="LLM_MODEL_FAST"), encoding="utf-8")
    settings = Settings()  # type: ignore[call-arg]
    print(f"Đã cập nhật {SERVICE_ENV_FILE}. Service đang chạy sẽ dùng cấu hình mới từ request kế tiếp.")
    show(settings)

    if args.test:
        client = LLMClient(settings)
        for role in ("chat", "fast"):
            try:
                result = await client.chat([{"role": "user", "content": "Trả lời đúng 1 câu: RAG là gì?"}], role=role)  # type: ignore[arg-type]
                print(f"  [{role}] {result.provider}/{result.model} {result.latency_ms}ms{' (dự phòng)' if result.fallback_used else ''}: {result.content.strip()[:140]}")
            except LLMUnavailableError as exc:
                print(f"  [{role}] lỗi: {exc}")
                return 1
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
