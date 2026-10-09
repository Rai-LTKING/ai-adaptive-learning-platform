"""Nạp mô hình nguy cơ đã huấn luyện (ml/models/*.joblib) và dự đoán theo mốc.

Mô hình được nạp lại khi file thay đổi (huấn luyện lại không cần khởi động lại service).
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from .rules import Thresholds

log = logging.getLogger(__name__)

MODEL_DIR = Path(__file__).resolve().parents[2] / "ml" / "models"
FILES = {"dropout": "dropout_v1.joblib", "performance": "performance_v1.joblib"}


@dataclass
class RiskModels:
    version: str
    features: list[str]
    cutoffs: list[int]
    models: dict[str, dict[int, object]]          # nhãn -> mốc -> mô hình đã hiệu chỉnh
    thresholds: dict[str, dict[int, Thresholds]]  # nhãn -> mốc -> ngưỡng

    def predict(self, label: str, cutoff: int, X: pd.DataFrame) -> np.ndarray:
        return self.models[label][cutoff].predict_proba(X[self.features])[:, 1]


_cache: RiskModels | None = None
_signature: tuple | None = None


def _files_signature() -> tuple | None:
    paths = [MODEL_DIR / name for name in FILES.values()]
    if not all(path.exists() for path in paths):
        return None
    return tuple(path.stat().st_mtime_ns for path in paths)


def load_models() -> RiskModels | None:
    """None nếu chưa có mô hình (chưa chạy `python -m ml.train`)."""
    global _cache, _signature
    signature = _files_signature()
    if signature is None:
        return None
    if _cache is not None and signature == _signature:
        return _cache
    bundles = {label: joblib.load(MODEL_DIR / name) for label, name in FILES.items()}
    first = bundles["dropout"]
    cutoffs = sorted(set(first["models"]) & set(bundles["performance"]["models"]))
    card = MODEL_DIR / "model_card.json"
    version = json.loads(card.read_text(encoding="utf-8")).get("model_version", first["version"]) if card.exists() else first["version"]
    _cache = RiskModels(
        version=f"oulad-{version}",
        features=list(first["features"]),
        cutoffs=cutoffs,
        models={label: {int(c): m for c, m in bundle["models"].items()} for label, bundle in bundles.items()},
        thresholds={
            label: {int(c): Thresholds(float(t["medium"]), float(t["high"])) for c, t in bundle["thresholds"].items()}
            for label, bundle in bundles.items()
        },
    )
    _signature = signature
    log.info("Risk models loaded: %s, cutoffs %s", _cache.version, cutoffs)
    return _cache
