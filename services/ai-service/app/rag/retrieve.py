"""Truy xuất đoạn tài liệu: hybrid search = dense (ngữ nghĩa, e5) + BM25 (từ khóa), gộp bằng RRF.

- Luôn lọc theo danh sách khóa học người dùng được phép xem (không bao giờ lộ tài liệu khóa khác).
- Gộp RRF trong code (không dùng fusion của Qdrant) để giữ điểm cosine của nhánh dense:
  điểm này dùng làm ngưỡng "có tài liệu liên quan hay không" cho AI Tutor.
- Ưu tiên nhẹ các đoạn thuộc bài đang học.
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field

from qdrant_client import models

from ..config import get_settings
from . import store
from .embeddings import embedder

RRF_K = 60
LESSON_BOOST = 1.15


@dataclass
class Hit:
    point_id: str
    text: str
    course_id: str
    lesson_id: str | None
    material_id: str | None
    source_type: str
    source_title: str
    lesson_title: str | None
    file_url: str | None
    page: int | None
    chunk_index: int
    dense_score: float | None = None
    sparse_score: float | None = None
    sparse_rank: int | None = None
    score: float = 0.0
    extra: dict = field(default_factory=dict)

    @property
    def source_key(self) -> str:
        return self.material_id or f"lesson:{self.lesson_id}"


def _hit(point: models.ScoredPoint) -> Hit:
    payload = point.payload or {}
    return Hit(
        point_id=str(point.id),
        text=payload.get("text", ""),
        course_id=payload.get("course_id", ""),
        lesson_id=payload.get("lesson_id"),
        material_id=payload.get("material_id"),
        source_type=payload.get("source_type", "MATERIAL"),
        source_title=payload.get("source_title", ""),
        lesson_title=payload.get("lesson_title"),
        file_url=payload.get("file_url"),
        page=payload.get("page"),
        chunk_index=int(payload.get("chunk_index", 0)),
    )


def course_filter(course_ids: list[str]) -> models.Filter:
    return models.Filter(must=[models.FieldCondition(key="course_id", match=models.MatchAny(any=course_ids))])


def fuse(dense: list[models.ScoredPoint], sparse: list[models.ScoredPoint], lesson_id: str | None = None) -> list[Hit]:
    """Reciprocal Rank Fusion; giữ điểm cosine dense để đặt ngưỡng liên quan."""
    hits: dict[str, Hit] = {}
    for rank, point in enumerate(dense, start=1):
        hit = hits.setdefault(str(point.id), _hit(point))
        hit.dense_score = float(point.score)
        hit.score += 1 / (RRF_K + rank)
    for rank, point in enumerate(sparse, start=1):
        hit = hits.setdefault(str(point.id), _hit(point))
        hit.sparse_rank = rank
        hit.sparse_score = float(point.score)
        hit.score += 1 / (RRF_K + rank)
    if lesson_id:
        for hit in hits.values():
            if hit.lesson_id == lesson_id:
                hit.score *= LESSON_BOOST
    return sorted(hits.values(), key=lambda h: h.score, reverse=True)


async def retrieve(query: str, course_ids: list[str], *, lesson_id: str | None = None, limit: int = 8, candidates: int = 30) -> list[Hit]:
    if not course_ids or not query.strip():
        return []
    model = embedder()
    dense_vector, sparse_vector = await asyncio.gather(
        asyncio.to_thread(model.embed_query, query),
        asyncio.to_thread(model.sparse_query, query),
    )
    flt = course_filter(course_ids)
    client = store.qdrant()
    dense, sparse = await asyncio.gather(
        client.query_points(store.collection(), query=dense_vector, using=store.DENSE, query_filter=flt, limit=candidates, with_payload=True),
        client.query_points(store.collection(), query=sparse_vector, using=store.SPARSE, query_filter=flt, limit=candidates, with_payload=True),
    )
    return fuse(dense.points, sparse.points, lesson_id)[:limit]


async def dense_similarity(query: str, texts: list[str]) -> list[float]:
    """Cosine giữa câu hỏi và các đoạn văn ngắn (ví dụ đề bài tập) — vector đã chuẩn hóa nên tích vô hướng = cosine."""
    if not texts:
        return []
    model = embedder()
    query_vector, vectors = await asyncio.gather(
        asyncio.to_thread(model.embed_query, query),
        asyncio.to_thread(model.embed_passages, texts),
    )
    return [sum(a * b for a, b in zip(query_vector, vector)) for vector in vectors]


def has_relevant_source(hits: list[Hit]) -> bool:
    """Câu hỏi có nội dung liên quan trong tài liệu không (cổng "không có trong tài liệu" của AI Tutor).

    Điểm cosine của e5 nằm trong dải hẹp nên dùng thêm điểm BM25: câu ngoài phạm vi hiếm khi khớp
    từ khóa đặc trưng. Ngưỡng hiệu chỉnh bằng eval/eval_retrieval.py (cấu hình RAG_* trong .env).
    """
    if not hits:
        return False
    s = get_settings()
    dense = max((h.dense_score or 0.0) for h in hits)
    bm25 = max((h.sparse_score or 0.0) for h in hits)
    return dense >= s.rag_strong_dense or (dense >= s.rag_min_dense and bm25 >= s.rag_min_bm25)


def relevant_hits(hits: list[Hit]) -> list[Hit]:
    """Bỏ cả danh sách nếu câu hỏi không có nguồn liên quan; nếu có, cắt phần đuôi kém liên quan."""
    if not has_relevant_source(hits):
        return []
    top = max((h.dense_score or 0.0) for h in hits)
    gap = get_settings().rag_tail_gap
    return [h for h in hits if (h.dense_score or 0.0) >= top - gap or (h.sparse_rank is not None and h.sparse_rank <= 2)]
