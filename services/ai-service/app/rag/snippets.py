"""Đoạn trích kết quả tìm kiếm và vị trí tô sáng từ khóa (so khớp không phân biệt dấu tiếng Việt)."""

from __future__ import annotations

import re
import unicodedata

STOPWORDS = {
    "là", "gì", "của", "và", "các", "những", "cho", "trong", "với", "được", "có", "không", "thì", "này", "đó",
    "một", "như", "về", "để", "khi", "nào", "sao", "bao", "nhiêu", "hãy", "giúp", "em", "tôi", "mình", "bạn",
    "ra", "vào", "từ", "theo", "nên", "cần", "làm", "thế", "vậy", "hay", "hoặc", "the", "a", "an", "of", "is", "what",
    "bởi", "quá", "nhiều", "bị", "rất", "lại", "đã", "sẽ", "đang", "cũng", "hơn", "mỗi", "phải", "sự", "việc", "điều",
    "người", "khác", "thể", "dùng", "trên", "dưới", "cách", "ai", "đâu", "nhau", "mà", "nếu", "vì",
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


def distinctive_terms(query: str) -> list[str]:
    """Từ khóa mà embedding hiểu kém nhưng khớp từ khóa rất chắc: chứa chữ số (mã lỗi 401, phiên bản 3.11, năm 2024)
    hoặc viết tắt in hoa (JWT, REST). Trả về dạng chữ thường, không trùng."""
    found: list[str] = []
    for word in _WORD.findall(unicodedata.normalize("NFC", query)):
        word = word.strip(".-")
        if not word:
            continue
        if any(ch.isdigit() for ch in word) or (len(word) >= 2 and word.isalpha() and word.isupper()):
            lowered = word.lower()
            if lowered not in found:
                found.append(lowered)
    return found


def highlight_terms(query: str) -> list[str]:
    """Cụm để tô sáng. Âm tiết tiếng Việt ngắn ("báo", "viên") xuất hiện khắp nơi nên ưu tiên cụm
    2 từ liên tiếp của câu hỏi; từ đơn chỉ tô khi đủ đặc trưng (>= 4 ký tự, có số hoặc viết hoa như LRS)."""
    words = [w.strip(".-") for w in _WORD.findall(unicodedata.normalize("NFC", query))]
    words = [w for w in words if w]
    phrases: list[str] = []
    for first, second in zip(words, words[1:]):
        if first.lower() in STOPWORDS or second.lower() in STOPWORDS:
            continue
        phrase = f"{first} {second}".lower()
        if phrase not in phrases:
            phrases.append(phrase)
    for word in words:
        lower = word.lower()
        acronym = word.isupper() and len(word) >= 2
        latin_term = lower.isascii() and len(lower) >= 5  # thuật ngữ không dấu: engagement, heatmap, xapi...
        distinctive = acronym or latin_term or any(ch.isdigit() for ch in word)
        if distinctive and lower not in STOPWORDS and lower not in phrases:
            phrases.append(lower)
    return phrases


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


def contains_all(text: str, terms: list[str]) -> bool:
    """Mọi từ khóa đều xuất hiện nguyên từ trong đoạn văn (không phân biệt dấu, hoa thường)."""
    folded = fold(text)
    return all(re.search(rf"(?<!\w){re.escape(fold(term))}(?!\w)", folded) for term in terms)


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
