"""Đoạn trích kết quả tìm kiếm và vị trí tô sáng từ khóa (so khớp không phân biệt dấu tiếng Việt)."""

from __future__ import annotations

import re
import unicodedata

STOPWORDS = {
    "là", "gì", "của", "và", "các", "những", "cho", "trong", "với", "được", "có", "không", "thì", "này", "đó",
    "một", "như", "về", "để", "khi", "nào", "sao", "bao", "nhiêu", "hãy", "giúp", "em", "tôi", "mình", "bạn",
    "ra", "vào", "từ", "theo", "nên", "cần", "làm", "thế", "vậy", "hay", "hoặc", "the", "a", "an", "of", "is", "what",
}
_WORD = re.compile(r"[\w\-\.\+#]+", re.UNICODE)


def fold_char(ch: str) -> str:
    """Bỏ dấu 1 ký tự, giữ nguyên độ dài chuỗi để vị trí trùng với chuỗi gốc."""
    if ch in "đĐ":
        return "d"
    base = unicodedata.normalize("NFD", ch)[0]
    return base.lower()


def fold(text: str) -> str:
    return "".join(fold_char(ch) for ch in unicodedata.normalize("NFC", text))


def query_terms(query: str) -> list[str]:
    terms: list[str] = []
    for word in _WORD.findall(unicodedata.normalize("NFC", query.lower())):
        word = word.strip(".-")
        if len(word) >= 2 and word not in STOPWORDS and word not in terms:
            terms.append(word)
    return terms


def find_matches(text: str, terms: list[str]) -> list[tuple[int, int]]:
    folded = fold(text)
    spans: list[tuple[int, int]] = []
    for term in terms:
        needle = fold(term)
        start = folded.find(needle)
        while start != -1:
            spans.append((start, start + len(needle)))
            start = folded.find(needle, start + len(needle))
    spans.sort()
    merged: list[tuple[int, int]] = []
    for start, end in spans:
        if merged and start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], end))
        else:
            merged.append((start, end))
    return merged


def make_snippet(text: str, terms: list[str], width: int = 240) -> tuple[str, list[tuple[int, int]]]:
    """Cắt đoạn ~width ký tự quanh lần khớp đầu tiên; trả về (đoạn trích, các vị trí tô sáng trong đoạn)."""
    text = unicodedata.normalize("NFC", " ".join(text.split()))
    matches = find_matches(text, terms)
    if len(text) <= width:
        return text, matches
    anchor = matches[0][0] if matches else 0
    start = max(0, anchor - width // 3)
    end = min(len(text), start + width)
    start = max(0, end - width)
    # Không cắt giữa từ
    if start > 0:
        space = text.find(" ", start)
        start = space + 1 if 0 <= space < anchor else start
    if end < len(text):
        space = text.rfind(" ", start, end)
        end = space if space > start else end
    snippet = text[start:end]
    prefix = "…" if start > 0 else ""
    suffix = "…" if end < len(text) else ""
    shifted = [(s - start + len(prefix), e - start + len(prefix)) for s, e in matches if s >= start and e <= end]
    return f"{prefix}{snippet}{suffix}", shifted
