"""Tính nguy cơ (nội bộ, X-Internal-Token). Gọi bởi analytics-service: job ban đêm, nút "Tính lại",
sự kiện chấm điểm (đã debounce). Không có endpoint cho sinh viên: xác suất nguy cơ chỉ dành cho giảng viên."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from ..deps.auth import require_internal
from ..risk import service
from ..risk.model import load_models

router = APIRouter(prefix="/internal/risk", dependencies=[Depends(require_internal)])


class RecomputeRequest(BaseModel):
    course_id: str | None = None
    user_ids: list[str] | None = None  # chỉ cập nhật các SV này (sau khi chấm điểm)


@router.post("/recompute")
async def recompute(body: RecomputeRequest) -> dict:
    if load_models() is None:
        raise HTTPException(503, "Chưa có mô hình nguy cơ: chạy `python -m ml.train` trong services/ai-service.")
    if body.course_id:
        return {"success": True, "data": await service.recompute_course(body.course_id, body.user_ids)}
    results = []
    for course_id in await service.courses_with_students():
        try:
            results.append(await service.recompute_course(course_id))
        except Exception as exc:  # noqa: BLE001 - một khóa lỗi không chặn các khóa khác
            results.append({"course_id": course_id, "error": str(exc)})
    return {
        "success": True,
        "data": {
            "courses": len(results),
            "students": sum(r.get("students", 0) for r in results),
            "alerts": sum(r.get("alerts", 0) for r in results),
            "errors": [r for r in results if "error" in r],
        },
    }


@router.get("/model")
async def model_info() -> dict:
    models = load_models()
    if models is None:
        return {"success": True, "data": None}
    return {
        "success": True,
        "data": {
            "version": models.version,
            "cutoffs": models.cutoffs,
            "thresholds": {label: {c: t.__dict__ for c, t in per.items()} for label, per in models.thresholds.items()},
        },
    }
