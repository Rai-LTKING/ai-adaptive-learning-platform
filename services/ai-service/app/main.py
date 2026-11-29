"""ai-service (FastAPI): RAG, Semantic Search, mô hình nguy cơ, Adaptive Learning, sinh nội dung AI."""

from __future__ import annotations

import asyncio
import logging
import os
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import HTTPException, RequestValidationError
from sqlalchemy import text

from . import db, events, json_time, realtime
from .config import get_settings
from .errors import validation_message
from .security import SecurityHeadersMiddleware, cors_options
from .llm.client import llm
from .risk.model import load_models
from .rag import store
from .rag.embeddings import embedder
from .state import ModelState
from .consumers.adaptive_consumer import run_adaptive_consumer
from .consumers import generate_consumer
from .consumers.content_consumer import run_content_consumer
from .generation import kinds as _generation_kinds  # noqa: F401 - đăng ký các loại nội dung AI
from .flashcards.service import run_reminder_loop
from .routes import adaptive, admin, flashcards, generate, internal, practice, risk, search, tutor
from .system_settings import load_llm_config

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s [%(name)s] %(message)s")
json_time.install()
log = logging.getLogger("ai-service")
# Thư viện HTTP (Qdrant, HuggingFace, OpenAI) log mọi request ở mức INFO: chỉ giữ cảnh báo.
for noisy in ("httpx", "httpcore", "huggingface_hub"):
    logging.getLogger(noisy).setLevel(logging.WARNING)


async def _warm_up_models() -> None:
    try:
        dimension = await asyncio.to_thread(lambda: embedder().dimension)
        await asyncio.to_thread(lambda: embedder().sparse)
        await store.ensure_collection(dimension)
        ModelState.status = "ready"
        ModelState.ready.set()
        log.info("Embedding model ready (%s, %s dims)", embedder().model_name, dimension)
    except Exception as exc:  # noqa: BLE001
        ModelState.status = "error"
        ModelState.error = str(exc)
        log.exception("Embedding warm-up failed")


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        await load_llm_config(force_db=True)
    except Exception:  # noqa: BLE001
        log.warning("Không nạp được cấu hình LLM từ DB khi khởi động, dùng cấu hình .env")
    background: list[asyncio.Task[Any]] = [
        asyncio.create_task(_warm_up_models()),
        asyncio.create_task(run_content_consumer()),
        asyncio.create_task(run_adaptive_consumer()),
        asyncio.create_task(generate_consumer.run_generate_consumer()),
        asyncio.create_task(run_reminder_loop()),
    ]
    app.state.background = background
    yield
    for task in background:
        task.cancel()
    await store.close()
    await realtime.close()
    await events.close()
    await generate_consumer.close()
    await db.dispose()


app = FastAPI(title="AI Service", version="0.1.0", lifespan=lifespan)
# Cùng quy tắc origin với các service Node: CORS_ORIGINS, mặc định localhost và mạng nội bộ.
app.add_middleware(CORSMiddleware, **cors_options(os.getenv("CORS_ORIGINS")))
app.add_middleware(SecurityHeadersMiddleware)
# Nén JSON từ 1KB; Starlette GZipMiddleware bỏ qua text/event-stream nên luồng SSE của AI Tutor vẫn chảy từng chữ.
app.add_middleware(GZipMiddleware, minimum_size=1024)


app.include_router(internal.router)
app.include_router(search.router)
app.include_router(tutor.router)
app.include_router(risk.router)
app.include_router(adaptive.router)
app.include_router(generate.router)
app.include_router(practice.router)
app.include_router(flashcards.router)
app.include_router(admin.router)


@app.exception_handler(HTTPException)
async def http_error(_request, exc: HTTPException):
    # Cùng định dạng lỗi với các service Node: { success: false, message }
    return JSONResponse(status_code=exc.status_code, content={"success": False, "message": exc.detail})


@app.exception_handler(RequestValidationError)
async def validation_error(_request, exc: RequestValidationError):
    # 422 mặc định của FastAPI là {"detail": [...]}; trả cùng định dạng để client hiện được lý do.
    return JSONResponse(status_code=422, content={"success": False, "code": "VALIDATION_ERROR", "message": validation_message(exc.errors())})


@app.exception_handler(Exception)
async def server_error(request, exc: Exception):
    # Không trả chi tiết lỗi nội bộ cho client; log đầy đủ ở server.
    log.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"success": False, "message": "Đã xảy ra lỗi máy chủ. Vui lòng thử lại."})


@app.get("/health")
@app.get("/api/ai/health")
async def health() -> dict[str, Any]:
    settings = get_settings()
    database = "ok"
    try:
        async with db.connect() as conn:
            await conn.execute(text("SELECT 1"))
    except Exception:  # noqa: BLE001
        database = "unavailable"
    qdrant_status = "ok"
    try:
        await store.qdrant().get_collections()
    except Exception:  # noqa: BLE001
        qdrant_status = "unavailable"
    ok = database == "ok" and qdrant_status == "ok" and ModelState.status == "ready"
    return {
        "status": "ok" if ok else "degraded",
        "service": "ai-service",
        "database": database,
        "qdrant": qdrant_status,
        "embedding": {"model": settings.embedding_model, "status": ModelState.status, "error": ModelState.error},
        "llm": llm().status(),
        "risk_model": (risk_models.version if (risk_models := load_models()) else None),
    }
