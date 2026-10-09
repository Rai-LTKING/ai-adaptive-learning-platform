"""Kiểm tra kết nối LLM: provider nào dùng được, model cấu hình có trong danh sách không, gửi thử
1 câu hỏi cho từng vai trò (chat, fast).

Chạy: npm run ai:check   (hoặc trong services/ai-service: .venv/Scripts/python -m scripts.check_llm)
Không in API key.
"""

from __future__ import annotations

import asyncio
import sys

from app.config import Settings
from app.llm.client import LLMClient, LLMUnavailableError


async def main() -> int:
    settings = Settings()  # type: ignore[call-arg]
    client = LLMClient(settings)
    if not client.providers:
        print("Chưa có PROXY_API_KEY hoặc GEMINI_API_KEY. Điền vào services/ai-service/.env (mẫu: .env.example).")
        return 1

    status = client.status()
    print("Providers:", ", ".join(p["name"] for p in status["providers"]))
    catalog = await client.list_models()
    known: set[str] = set()
    for provider, models in catalog.items():
        if isinstance(models, str):
            print(f"[{provider}] {models}")
        else:
            known.update(models)
            print(f"[{provider}] {len(models)} model (xem đầy đủ: npm run ai:model)")

    if not settings.llm_model_chat:
        print("Chưa đặt model. Ví dụ: npm run ai:model -- gemini-3.8-flash")
        return 1

    code = 0
    for role in ("chat", "fast"):
        models = status["models"][role]
        missing = [m for m in models if known and m not in known]
        print(f"\n[{role}] model: {' -> '.join(models)}  reasoning={status['reasoning'][role] or 'mặc định'}")
        if missing:
            print(f"  ⚠ Không có trong danh sách provider: {', '.join(missing)}")
        try:
            result = await client.chat([{"role": "user", "content": "Trả lời đúng 1 câu: RAG là gì?"}], role=role)  # type: ignore[arg-type]
            note = " (đang dùng model/provider dự phòng)" if result.fallback_used else ""
            print(f"  {result.provider}/{result.model} {result.latency_ms}ms{note}: {result.content.strip()[:160]}")
            if result.truncated:
                print("  ⚠ Câu trả lời bị cắt (finish_reason=length): tăng max_tokens hoặc giảm reasoning.")
        except LLMUnavailableError as exc:
            print(f"  ✗ {exc}")
            code = 1
    return code


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
