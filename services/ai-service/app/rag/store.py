"""Qdrant: một collection `lms_chunks` cho mọi đoạn tài liệu và nội dung bài học.

- Named vector `dense` (cosine) + sparse vector `bm25` (IDF do Qdrant tính).
- Payload index theo course_id / lesson_id / material_id / source_type để lọc nhanh và
  luôn bắt buộc lọc theo khóa học khi truy xuất (sinh viên chỉ thấy tài liệu khóa mình học).
- Point id sinh xác định (uuid5) từ nguồn + thứ tự đoạn: xử lý lại cho cùng kết quả.
"""

from __future__ import annotations

import logging
import uuid
from typing import Any
from urllib.parse import urlsplit

from qdrant_client import AsyncQdrantClient, models

from ..config import get_settings

log = logging.getLogger(__name__)

DENSE = "dense"
SPARSE = "bm25"
POINT_NAMESPACE = uuid.UUID("6b0f3c8e-1a52-4c2e-9f61-7d3a5b2e9c10")
PAYLOAD_INDEXES = ("course_id", "lesson_id", "material_id", "source_type")

_client: AsyncQdrantClient | None = None


def qdrant() -> AsyncQdrantClient:
    global _client
    if _client is None:
        s = get_settings()
        parts = urlsplit(s.qdrant_url)
        # Trên Railway Public Domain (https://...up.railway.app không ghi kèm :port), Qdrant lắng nghe qua HTTPS cổng 443
        # thay vì cổng mặc định 6333 của qdrant-client.
        explicit_port = 443 if (parts.scheme == "https" and parts.port is None) else parts.port
        kwargs: dict[str, Any] = {"url": s.qdrant_url, "timeout": 30}
        if explicit_port is not None:
            kwargs["port"] = explicit_port
        if s.qdrant_api_key.strip():
            kwargs["api_key"] = s.qdrant_api_key.strip()
        _client = AsyncQdrantClient(**kwargs)
    return _client


def collection() -> str:
    return get_settings().qdrant_collection


def point_id(source_type: str, source_id: str, chunk_index: int) -> str:
    return str(uuid.uuid5(POINT_NAMESPACE, f"{source_type}:{source_id}:{chunk_index}"))


class EmbeddingDimensionMismatch(RuntimeError):
    pass


async def ensure_collection(dimension: int) -> None:
    client = qdrant()
    name = collection()
    if await client.collection_exists(name):
        info = await client.get_collection(name)
        vectors = info.config.params.vectors
        current = vectors.get(DENSE).size if isinstance(vectors, dict) and DENSE in vectors else None
        if current != dimension:
            raise EmbeddingDimensionMismatch(
                f"Collection {name} dùng vector {current} chiều nhưng model hiện tại sinh {dimension} chiều. "
                "Đổi QDRANT_COLLECTION hoặc xóa collection rồi chạy lại reindex."
            )
        return
    await client.create_collection(
        collection_name=name,
        vectors_config={DENSE: models.VectorParams(size=dimension, distance=models.Distance.COSINE)},
        sparse_vectors_config={SPARSE: models.SparseVectorParams(modifier=models.Modifier.IDF)},
    )
    for field_name in PAYLOAD_INDEXES:
        await client.create_payload_index(name, field_name=field_name, field_schema=models.PayloadSchemaType.KEYWORD)
    log.info("Created Qdrant collection %s (%s dims)", name, dimension)


def _match(**conditions: str) -> models.Filter:
    return models.Filter(must=[models.FieldCondition(key=k, match=models.MatchValue(value=v)) for k, v in conditions.items()])


async def delete_where(**conditions: str) -> None:
    await qdrant().delete(collection(), points_selector=models.FilterSelector(filter=_match(**conditions)), wait=True)


async def set_payload_where(payload: dict[str, Any], **conditions: str) -> None:
    await qdrant().set_payload(collection(), payload=payload, points=_match(**conditions), wait=True)


async def upsert(points: list[models.PointStruct]) -> None:
    for start in range(0, len(points), 128):
        await qdrant().upsert(collection(), points=points[start:start + 128], wait=True)


async def count_where(**conditions: str) -> int:
    result = await qdrant().count(collection(), count_filter=_match(**conditions), exact=True)
    return result.count


async def close() -> None:
    global _client
    if _client is not None:
        await _client.close()
        _client = None
