"""Đưa tài liệu khóa học và nội dung bài học vào Qdrant.

Luồng tài liệu: PROCESSING -> tải file -> trích văn bản -> chia đoạn -> embed (dense + BM25)
-> thay toàn bộ point cũ của tài liệu -> ghi Vector_Store_Chunks -> PROCESSED / FAILED.
Mỗi lần đổi trạng thái được đẩy realtime tới giảng viên (room course:<id>:staff).

Chỉ index tài liệu và nội dung bài học. Không bao giờ index đề quiz hay đáp án.
"""

from __future__ import annotations

import asyncio
import json
import logging
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone

import httpx
from qdrant_client import models
from sqlalchemy import text

from .. import realtime
from ..config import get_settings
from ..db import connect, transaction
from . import store
from .chunking import Chunk, chunk_sections, context_header
from .embeddings import embedder
from .extract import Section, UnsupportedDocument, detect_kind, extract, html_to_text

log = logging.getLogger(__name__)


@dataclass
class IngestOutcome:
    status: str  # PROCESSED | FAILED | SKIPPED
    chunks: int = 0
    error: str | None = None


def _now() -> datetime:
    # Cột timestamp(3) không có múi giờ của Prisma lưu theo UTC.
    return datetime.now(timezone.utc).replace(tzinfo=None)


async def _set_material_status(material_id: str, course_id: str, status: str, *, chunks: int | None = None, error: str | None = None) -> None:
    async with transaction() as conn:
        await conn.execute(
            text(
                """
                UPDATE course_materials
                SET parsed_status = CAST(CAST(:status AS TEXT) AS "ParsedStatus"),
                    chunk_count = COALESCE(CAST(:chunks AS INTEGER), chunk_count),
                    parse_error = CAST(:error AS TEXT),
                    indexed_at = CASE WHEN CAST(:processed AS BOOLEAN) THEN CAST(:now AS TIMESTAMP) ELSE indexed_at END
                WHERE id = :id
                """
            ),
            {"status": status, "chunks": chunks, "error": error, "processed": status == "PROCESSED", "id": material_id, "now": _now()},
        )
    await realtime.publish(
        realtime.staff_room(course_id),
        "material:index_status",
        {"courseId": course_id, "materialId": material_id, "status": status, "chunk_count": chunks, "error": error, "updated_at": _now().isoformat() + "Z"},
    )


async def _download(url: str) -> tuple[bytes, str | None]:
    limit = get_settings().ingest_max_file_mb * 1024 * 1024
    async with httpx.AsyncClient(follow_redirects=True, timeout=60) as client:
        async with client.stream("GET", url) as response:
            if response.status_code >= 400:
                raise UnsupportedDocument(f"Không tải được tài liệu (HTTP {response.status_code}).")
            declared = int(response.headers.get("content-length") or 0)
            if declared > limit:
                raise UnsupportedDocument(f"Tài liệu vượt giới hạn {get_settings().ingest_max_file_mb}MB.")
            buffer = bytearray()
            async for part in response.aiter_bytes():
                buffer.extend(part)
                if len(buffer) > limit:
                    raise UnsupportedDocument(f"Tài liệu vượt giới hạn {get_settings().ingest_max_file_mb}MB.")
            return bytes(buffer), response.headers.get("content-type")


async def _index_chunks(
    chunks: list[Chunk],
    *,
    source_type: str,
    source_id: str,
    course_id: str,
    lesson_id: str | None,
    material_id: str | None,
    source_title: str,
    lesson_title: str | None,
    file_url: str | None,
) -> None:
    """Thay toàn bộ point + dòng Vector_Store_Chunks của một nguồn bằng các đoạn mới."""
    model = embedder()
    texts = [chunk.embed_text for chunk in chunks]
    dense = await asyncio.to_thread(model.embed_passages, texts) if texts else []
    sparse = await asyncio.to_thread(model.sparse_passages, texts) if texts else []

    key = {"material_id": material_id} if material_id else {"lesson_id": source_id, "source_type": source_type}
    await store.delete_where(**key)
    points = [
        models.PointStruct(
            id=store.point_id(source_type, source_id, chunk.index),
            vector={store.DENSE: dense[i], store.SPARSE: sparse[i]},
            payload={
                "course_id": course_id,
                "lesson_id": lesson_id,
                "material_id": material_id,
                "source_type": source_type,
                "source_title": source_title,
                "lesson_title": lesson_title,
                "file_url": file_url,
                "page": chunk.page,
                "chunk_index": chunk.index,
                "text": chunk.text,
            },
        )
        for i, chunk in enumerate(chunks)
    ]
    await store.upsert(points)

    async with transaction() as conn:
        if material_id:
            await conn.execute(text("DELETE FROM vector_store_chunks WHERE material_id = :id"), {"id": material_id})
        else:
            await conn.execute(text("DELETE FROM vector_store_chunks WHERE lesson_id = :id AND source_type = :type"), {"id": source_id, "type": source_type})
        if chunks:
            await conn.execute(
                text(
                    """
                    INSERT INTO vector_store_chunks (id, material_id, lesson_id, course_id, source_type, qdrant_point_id, content_chunk, chunk_index, page, embedding_model, metadata)
                    VALUES (:id, :material_id, :lesson_id, :course_id, :source_type, :point_id, :content, :chunk_index, :page, :model, CAST(:metadata AS jsonb))
                    """
                ),
                [
                    {
                        "id": str(uuid.uuid4()),
                        "material_id": material_id,
                        "lesson_id": lesson_id,
                        "course_id": course_id,
                        "source_type": source_type,
                        "point_id": str(point.id),
                        "content": chunk.text,
                        "chunk_index": chunk.index,
                        "page": chunk.page,
                        "model": model.model_name,
                        "metadata": json.dumps({"source_title": source_title}),
                    }
                    for chunk, point in zip(chunks, points)
                ],
            )


async def ingest_material(material_id: str) -> IngestOutcome:
    async with connect() as conn:
        row = (
            await conn.execute(
                text(
                    """
                    SELECT m.id, COALESCE(m.course_id, l.course_id) AS course_id, m.lesson_id, m.file_name, m.file_url, m.file_type,
                           c.title AS course_title, l.title AS lesson_title
                    FROM course_materials m
                    LEFT JOIN lessons l ON l.id = m.lesson_id
                    LEFT JOIN courses c ON c.id = COALESCE(m.course_id, l.course_id)
                    WHERE m.id = :id
                    """
                ),
                {"id": material_id},
            )
        ).mappings().first()
    if not row or not row["course_id"]:
        await store.delete_where(material_id=material_id)
        return IngestOutcome("SKIPPED", error="Tài liệu không còn tồn tại.")

    course_id = row["course_id"]
    await _set_material_status(material_id, course_id, "PROCESSING", error=None)
    settings = get_settings()
    try:
        kind = detect_kind(row["file_name"], row["file_url"], row["file_type"])
        if kind in {"video", "image"}:
            extract(kind, b"", settings.ingest_max_pages)  # ném UnsupportedDocument với thông báo phù hợp
        data, content_type = await _download(row["file_url"])
        if kind == "unknown":
            kind = detect_kind(row["file_name"], row["file_url"], row["file_type"], content_type)
        sections = await asyncio.to_thread(extract, kind, data, settings.ingest_max_pages)
        header = context_header(row["course_title"], row["lesson_title"], row["file_name"])
        chunks = chunk_sections(sections, header, settings.chunk_size, settings.chunk_overlap)
        if not chunks:
            raise UnsupportedDocument("Không tìm thấy nội dung chữ trong tài liệu.")
        await _index_chunks(
            chunks,
            source_type="MATERIAL",
            source_id=material_id,
            course_id=course_id,
            lesson_id=row["lesson_id"],
            material_id=material_id,
            source_title=row["file_name"],
            lesson_title=row["lesson_title"],
            file_url=row["file_url"],
        )
        await _set_material_status(material_id, course_id, "PROCESSED", chunks=len(chunks), error=None)
        log.info("Indexed material %s (%s chunks)", material_id, len(chunks))
        return IngestOutcome("PROCESSED", len(chunks))
    except UnsupportedDocument as exc:
        await store.delete_where(material_id=material_id)
        await _set_material_status(material_id, course_id, "FAILED", chunks=0, error=str(exc))
        return IngestOutcome("FAILED", error=str(exc))
    except Exception as exc:  # noqa: BLE001 - lỗi hạ tầng: báo giảng viên, giữ log chi tiết
        log.exception("Ingest material %s failed", material_id)
        await _set_material_status(material_id, course_id, "FAILED", error="Lỗi hệ thống khi xử lý tài liệu, vui lòng thử lại.")
        return IngestOutcome("FAILED", error=str(exc))


async def ingest_lesson(lesson_id: str) -> IngestOutcome:
    async with connect() as conn:
        row = (
            await conn.execute(
                text("SELECT l.id, l.course_id, l.title, l.content, c.title AS course_title FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.id = :id"),
                {"id": lesson_id},
            )
        ).mappings().first()
    if not row:
        await remove_lesson(lesson_id)
        return IngestOutcome("SKIPPED")
    content = html_to_text(row["content"] or "")
    settings = get_settings()
    header = context_header(row["course_title"], row["title"], f"Nội dung bài: {row['title']}")
    chunks = chunk_sections([Section(text=content)], header, settings.chunk_size, settings.chunk_overlap) if content else []
    await _index_chunks(
        chunks,
        source_type="LESSON_CONTENT",
        source_id=lesson_id,
        course_id=row["course_id"],
        lesson_id=lesson_id,
        material_id=None,
        source_title=f"Nội dung bài: {row['title']}",
        lesson_title=row["title"],
        file_url=None,
    )
    log.info("Indexed lesson %s content (%s chunks)", lesson_id, len(chunks))
    return IngestOutcome("PROCESSED", len(chunks))


async def remove_material(material_id: str) -> None:
    await store.delete_where(material_id=material_id)


async def remove_lesson(lesson_id: str) -> None:
    """Xóa nội dung HTML của bài. Tài liệu của bài được lms-api chuyển về mục chung của khóa
    và phát sự kiện content.material.lesson_changed riêng, nên không bị xóa ở đây."""
    await store.delete_where(lesson_id=lesson_id, source_type="LESSON_CONTENT")
    async with transaction() as conn:
        await conn.execute(text("DELETE FROM vector_store_chunks WHERE lesson_id = :id AND source_type = 'LESSON_CONTENT'"), {"id": lesson_id})


async def remove_course(course_id: str) -> None:
    await store.delete_where(course_id=course_id)


async def move_material(material_id: str) -> None:
    """Tài liệu được gắn sang bài khác: chỉ cập nhật payload, không cần embed lại."""
    async with connect() as conn:
        row = (
            await conn.execute(
                text("SELECT m.lesson_id, l.title AS lesson_title FROM course_materials m LEFT JOIN lessons l ON l.id = m.lesson_id WHERE m.id = :id"),
                {"id": material_id},
            )
        ).mappings().first()
    if not row:
        await remove_material(material_id)
        return
    await store.set_payload_where({"lesson_id": row["lesson_id"], "lesson_title": row["lesson_title"]}, material_id=material_id)
    async with transaction() as conn:
        await conn.execute(text("UPDATE vector_store_chunks SET lesson_id = :lesson WHERE material_id = :id"), {"lesson": row["lesson_id"], "id": material_id})
