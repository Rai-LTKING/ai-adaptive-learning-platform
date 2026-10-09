"""Embedding chạy local bằng fastembed (ONNX, CPU): vector dense đa ngôn ngữ + vector sparse BM25.

Dense: mặc định intfloat/multilingual-e5-large (tốt cho tiếng Việt). Họ e5 yêu cầu tiền tố
"query: " cho câu hỏi và "passage: " cho đoạn tài liệu.
Sparse: BM25 để tìm theo từ khóa (mã lệnh, thuật ngữ) — dùng cho hybrid search ở tuần 11.
"""

from __future__ import annotations

import inspect
import logging
import threading
from functools import cached_property

from fastembed import SparseTextEmbedding, TextEmbedding
from qdrant_client import models

from ..config import get_settings

log = logging.getLogger(__name__)


class Embedder:
    def __init__(self) -> None:
        settings = get_settings()
        self.model_name = settings.embedding_model
        self.sparse_model_name = settings.sparse_model
        self.batch_size = settings.embedding_batch_size
        self._cache_dir = settings.embedding_cache_dir
        self._lock = threading.Lock()  # ONNX session dùng chung giữa các luồng

    @property
    def uses_e5_prefix(self) -> bool:
        return "e5" in self.model_name.lower()

    @cached_property
    def dense(self) -> TextEmbedding:
        log.info("Loading dense embedding model %s ...", self.model_name)
        return TextEmbedding(model_name=self.model_name, cache_dir=self._cache_dir)

    @cached_property
    def sparse(self) -> SparseTextEmbedding:
        kwargs: dict = {"model_name": self.sparse_model_name, "cache_dir": self._cache_dir}
        # Tiếng Việt không có bộ stemmer; tắt stemming nếu phiên bản fastembed hỗ trợ.
        from fastembed.sparse.bm25 import Bm25

        if "disable_stemmer" in inspect.signature(Bm25.__init__).parameters:
            kwargs["disable_stemmer"] = True
        log.info("Loading sparse model %s ...", self.sparse_model_name)
        return SparseTextEmbedding(**kwargs)

    @cached_property
    def dimension(self) -> int:
        return len(self.embed_query("kiểm tra kích thước vector"))

    def _passages(self, texts: list[str]) -> list[str]:
        return [f"passage: {t}" for t in texts] if self.uses_e5_prefix else texts

    def embed_passages(self, texts: list[str]) -> list[list[float]]:
        with self._lock:
            return [vector.tolist() for vector in self.dense.embed(self._passages(texts), batch_size=self.batch_size)]

    def embed_query(self, text: str) -> list[float]:
        query = f"query: {text}" if self.uses_e5_prefix else text
        with self._lock:
            return next(iter(self.dense.embed([query]))).tolist()

    def sparse_passages(self, texts: list[str]) -> list[models.SparseVector]:
        with self._lock:
            return [models.SparseVector(indices=v.indices.tolist(), values=v.values.tolist()) for v in self.sparse.embed(texts, batch_size=self.batch_size)]

    def sparse_query(self, text: str) -> models.SparseVector:
        with self._lock:
            vector = next(iter(self.sparse.query_embed(text)))
        return models.SparseVector(indices=vector.indices.tolist(), values=vector.values.tolist())


_embedder: Embedder | None = None


def embedder() -> Embedder:
    global _embedder
    if _embedder is None:
        _embedder = Embedder()
    return _embedder
