"""Chấm bài luyện tập ngay trên ai-service (các loại câu tự chấm được). Cùng định dạng câu trả lời với trang làm quiz:
{optionId} | {optionIds} | {value} | {text} | {blanks: {id: text}}.
"""

from __future__ import annotations

import re
import unicodedata
from typing import Any

GRADABLE_TYPES = ("SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE", "YES_NO", "SHORT_ANSWER", "FILL_BLANK")


def normalize_text(value: str, grading: dict[str, Any]) -> str:
    text = str(value or "")
    if grading.get("collapseWhitespace", True):
        text = re.sub(r"\s+", " ", text)
    text = text.strip()
    if not grading.get("caseSensitive", False):
        text = text.lower()
    if not grading.get("accentSensitive", True):
        text = "".join(ch for ch in unicodedata.normalize("NFD", text.replace("đ", "d").replace("Đ", "D")) if unicodedata.category(ch) != "Mn")
    return text


def is_correct(question: dict[str, Any], answer: dict[str, Any] | None) -> bool:
    if not isinstance(answer, dict):
        return False
    key = question.get("answer_key") or {}
    grading = question.get("grading_config") or {}
    kind = question.get("type")
    if kind == "SINGLE_CHOICE":
        return answer.get("optionId") is not None and answer.get("optionId") == key.get("optionId")
    if kind == "MULTIPLE_CHOICE":
        chosen = answer.get("optionIds")
        return isinstance(chosen, list) and bool(chosen) and set(map(str, chosen)) == set(map(str, key.get("optionIds") or []))
    if kind in ("TRUE_FALSE", "YES_NO"):
        return answer.get("value") is not None and str(answer.get("value")) == str(key.get("value"))
    if kind == "SHORT_ANSWER":
        accepted = {normalize_text(item, grading) for item in key.get("acceptedAnswers") or []}
        return normalize_text(answer.get("text", ""), grading) in accepted
    if kind == "FILL_BLANK":
        given = answer.get("blanks") if isinstance(answer.get("blanks"), dict) else {}
        blanks = key.get("blanks") or []
        return bool(blanks) and all(
            normalize_text(given.get(blank["id"], ""), grading) in {normalize_text(item, grading) for item in blank.get("acceptedAnswers") or []}
            for blank in blanks
        )
    return False


def correct_answer_text(question: dict[str, Any]) -> str:
    """Đáp án đúng dạng chữ để hiển thị sau khi nộp."""
    key = question.get("answer_key") or {}
    options = {option["id"]: option["text"] for option in question.get("options") or []}
    kind = question.get("type")
    if kind == "SINGLE_CHOICE":
        return f"{key.get('optionId')}. {options.get(key.get('optionId'), '')}".strip()
    if kind == "MULTIPLE_CHOICE":
        return "; ".join(f"{oid}. {options.get(oid, '')}" for oid in key.get("optionIds") or [])
    if kind == "TRUE_FALSE":
        return "Đúng" if key.get("value") == "true" else "Sai"
    if kind == "YES_NO":
        return "Có" if key.get("value") == "yes" else "Không"
    if kind == "SHORT_ANSWER":
        return " / ".join(key.get("acceptedAnswers") or [])
    if kind == "FILL_BLANK":
        return "; ".join(" / ".join(blank.get("acceptedAnswers") or []) for blank in key.get("blanks") or [])
    return ""


def grade_session(questions: list[dict[str, Any]], answers: dict[str, Any]) -> tuple[dict[str, dict[str, Any]], int, float]:
    """Trả về (answers đã chấm theo id câu, số câu đúng, điểm thang 10)."""
    graded = {}
    correct = 0
    for question in questions:
        answer = answers.get(question["id"])
        ok = is_correct(question, answer)
        correct += int(ok)
        graded[question["id"]] = {"answer": answer, "correct": ok}
    score = round(10 * correct / len(questions), 2) if questions else 0.0
    return graded, correct, score
