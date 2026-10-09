"""Kiểm tra kết nối LLM: liệt kê model của từng provider và gửi 1 câu hỏi ngắn.

Chạy: services/ai-service/.venv/Scripts/python -m scripts.check_llm   (trong thư mục services/ai-service)
Dùng để chọn LLM_MODEL_CHAT / LLM_MODEL_FAST cho .env. Không in API key.
"""

from __future__ import annotations

import asyncio
import sys

from app.config import get_settings
from app.llm.client import LLMUnavailableError, llm


async def main() -> int:
    settings = get_settings()
    client = llm()
    if not client.configured:
        print("Chưa có PROXY_API_KEY hoặc GEMINI_API_KEY. Điền vào services/ai-service/.env (mẫu: .env.example).")
        return 1
    print("Providers:", ", ".join(p["name"] for p in client.status()))
    for provider, models in (await client.list_models()).items():
        if isinstance(models, str):
            print(f"[{provider}] {models}")
        else:
            gemini = [m for m in models if "gemini" in m.lower()] or models
            print(f"[{provider}] {len(models)} model, ví dụ: {', '.join(gemini[:15])}")
    if not settings.llm_model_chat:
        print("Chọn một model ở trên, điền LLM_MODEL_CHAT và LLM_MODEL_FAST vào services/ai-service/.env rồi chạy lại để thử hỏi.")
        return 0
    try:
        result = await client.chat([{"role": "user", "content": "Trả lời đúng 1 câu: RAG là gì?"}], max_tokens=120)
        print(f"[{result.provider}/{result.model}] {result.latency_ms}ms: {result.content.strip()}")
    except LLMUnavailableError as exc:
        print(exc)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
