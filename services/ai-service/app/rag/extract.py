"""Trích văn bản từ tài liệu khóa học, giữ số trang/slide để trích dẫn nguồn chính xác."""

from __future__ import annotations

import io
import re
from dataclasses import dataclass
from pathlib import PurePosixPath
from urllib.parse import urlsplit

from bs4 import BeautifulSoup


@dataclass(frozen=True)
class Section:
    text: str
    page: int | None = None  # trang PDF / slide PPTX (bắt đầu từ 1)


class UnsupportedDocument(Exception):
    """Định dạng chưa hỗ trợ cho AI (thông báo hiển thị cho giảng viên)."""


TEXT_EXTENSIONS = {".txt", ".md", ".csv", ".json", ".py", ".js", ".ts", ".java", ".c", ".cpp", ".cs", ".sql", ".html", ".htm"}
VIDEO_EXTENSIONS = {".mp4", ".mov", ".webm", ".mkv", ".avi", ".m4v"}
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".svg"}


def detect_kind(file_name: str, file_url: str, file_type: str | None = None, content_type: str | None = None) -> str:
    """pdf | docx | pptx | html | text | video | image | unknown."""
    candidates = [PurePosixPath(file_name or "").suffix.lower(), PurePosixPath(urlsplit(file_url or "").path).suffix.lower()]
    for ext in candidates:
        if ext == ".pdf":
            return "pdf"
        if ext == ".docx":
            return "docx"
        if ext == ".pptx":
            return "pptx"
        if ext in {".html", ".htm"}:
            return "html"
        if ext in TEXT_EXTENSIONS:
            return "text"
        if ext in VIDEO_EXTENSIONS:
            return "video"
        if ext in IMAGE_EXTENSIONS:
            return "image"
    ctype = (content_type or "").lower()
    hint = (file_type or "").lower()
    if "pdf" in ctype or hint == "pdf":
        return "pdf"
    if "wordprocessingml" in ctype:
        return "docx"
    if "presentationml" in ctype:
        return "pptx"
    if ctype.startswith("text/html"):
        return "html"
    if ctype.startswith("text/"):
        return "text"
    if ctype.startswith("video/") or hint == "video":
        return "video"
    if ctype.startswith("image/") or hint == "image":
        return "image"
    return "unknown"


_SPACES = re.compile(r"[ \t ]+")
_BLANK_LINES = re.compile(r"\n{3,}")


def clean_text(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = _SPACES.sub(" ", text)
    text = "\n".join(line.strip() for line in text.split("\n"))
    return _BLANK_LINES.sub("\n\n", text).strip()


def html_to_text(html: str) -> str:
    soup = BeautifulSoup(html or "", "html.parser")
    for tag in soup(["script", "style", "noscript"]):
        tag.decompose()
    for br in soup.find_all("br"):
        br.replace_with("\n")
    for block in soup.find_all(["p", "div", "li", "h1", "h2", "h3", "h4", "h5", "h6", "tr", "pre", "blockquote"]):
        block.append("\n")
    return clean_text(soup.get_text())


def extract_pdf(data: bytes, max_pages: int) -> list[Section]:
    import pymupdf

    sections: list[Section] = []
    with pymupdf.open(stream=data, filetype="pdf") as doc:
        if doc.page_count > max_pages:
            raise UnsupportedDocument(f"Tài liệu có {doc.page_count} trang, vượt giới hạn {max_pages} trang.")
        for index, page in enumerate(doc):
            text = clean_text(page.get_text("text"))
            if text:
                sections.append(Section(text=text, page=index + 1))
    return sections


def extract_docx(data: bytes) -> list[Section]:
    from docx import Document

    document = Document(io.BytesIO(data))
    lines = [p.text for p in document.paragraphs]
    for table in document.tables:
        for row in table.rows:
            lines.append(" | ".join(cell.text.strip() for cell in row.cells))
    text = clean_text("\n".join(lines))
    return [Section(text=text)] if text else []


def extract_pptx(data: bytes, max_pages: int) -> list[Section]:
    from pptx import Presentation

    presentation = Presentation(io.BytesIO(data))
    slides = list(presentation.slides)
    if len(slides) > max_pages:
        raise UnsupportedDocument(f"Bài trình chiếu có {len(slides)} slide, vượt giới hạn {max_pages}.")
    sections: list[Section] = []
    for index, slide in enumerate(slides):
        parts: list[str] = []
        for shape in slide.shapes:
            if shape.has_text_frame:
                parts.append(shape.text_frame.text)
        if slide.has_notes_slide and slide.notes_slide.notes_text_frame is not None:
            parts.append(slide.notes_slide.notes_text_frame.text)
        text = clean_text("\n".join(parts))
        if text:
            sections.append(Section(text=text, page=index + 1))
    return sections


def decode_text(data: bytes) -> str:
    for encoding in ("utf-8-sig", "utf-16", "cp1258", "latin-1"):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", errors="ignore")


def extract(kind: str, data: bytes, max_pages: int) -> list[Section]:
    if kind == "pdf":
        sections = extract_pdf(data, max_pages)
        if not sections:
            raise UnsupportedDocument("Tài liệu dạng ảnh (scan), chưa hỗ trợ nhận dạng chữ (OCR).")
        return sections
    if kind == "docx":
        return extract_docx(data)
    if kind == "pptx":
        return extract_pptx(data, max_pages)
    if kind == "html":
        text = html_to_text(decode_text(data))
        return [Section(text=text)] if text else []
    if kind == "text":
        text = clean_text(decode_text(data))
        return [Section(text=text)] if text else []
    if kind == "video":
        raise UnsupportedDocument("Video chưa được hỗ trợ cho AI (cần bản ghi lời giảng).")
    if kind == "image":
        raise UnsupportedDocument("Hình ảnh chưa được hỗ trợ cho AI.")
    raise UnsupportedDocument("Định dạng tài liệu chưa hỗ trợ cho AI (hỗ trợ PDF, DOCX, PPTX, TXT, MD, HTML).")
