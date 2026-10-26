"""Định dạng lỗi chung với các service Node: { success: false, message }."""

from __future__ import annotations

from typing import Any, Sequence

FIELD_LABELS = {"count": "Số câu", "question": "Câu hỏi", "course_id": "Khóa học", "lesson_id": "Bài học", "grade": "Mức đánh giá", "q": "Từ khóa"}


def validation_message(errors: Sequence[dict[str, Any]]) -> str:
    """Lỗi kiểm tra dữ liệu (422) của FastAPI -> một câu dễ đọc, thay vì mảng `detail` mà client không hiển thị được."""
    if not errors:
        return "Dữ liệu gửi lên không hợp lệ."
    first = errors[0]
    loc = [str(part) for part in first.get("loc", ()) if part not in ("body", "query", "path", "header")]
    field = FIELD_LABELS.get(loc[-1], loc[-1]) if loc else ""
    msg = str(first.get("msg") or "giá trị không hợp lệ")
    return f"Dữ liệu không hợp lệ: {field} — {msg}" if field else f"Dữ liệu không hợp lệ: {msg}"
