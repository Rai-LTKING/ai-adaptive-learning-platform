"""Chia văn bản thành đoạn cho RAG.

- Chia theo trang/slide trước (giữ số trang để trích dẫn), sau đó chia đệ quy theo đoạn văn,
  dòng, câu (~1000 ký tự, chồng 150 ký tự).
- Văn bản dùng để embed có thêm phần đầu ngữ cảnh "Khóa | Bài | Tài liệu" (contextual chunk)
  giúp truy xuất đúng bài khi nhiều tài liệu nói về cùng chủ đề; văn bản lưu để hiển thị
  trích dẫn thì giữ nguyên.
"""

from __future__ import annotations

from dataclasses import dataclass

from langchain_text_splitters import RecursiveCharacterTextSplitter

from .extract import Section

MIN_CHUNK_CHARS = 40


@dataclass(frozen=True)
class Chunk:
    index: int
    text: str
    page: int | None
    embed_text: str


def context_header(course_title: str, lesson_title: str | None, source_title: str) -> str:
    return f"Khóa học: {course_title} | Bài: {lesson_title or 'Tài liệu chung của khóa'} | Nguồn: {source_title}"


def chunk_sections(sections: list[Section], header: str, chunk_size: int = 1000, overlap: int = 150) -> list[Chunk]:
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=chunk_size,
        chunk_overlap=overlap,
        separators=["\n\n", "\n", ". ", "; ", ", ", " ", ""],
        keep_separator=False,
    )
    chunks: list[Chunk] = []
    for section in sections:
        for piece in splitter.split_text(section.text):
            text = piece.strip()
            if len(text) < MIN_CHUNK_CHARS and chunks and chunks[-1].page == section.page:
                # Mẩu quá ngắn (tiêu đề, số trang) gộp vào đoạn trước của cùng trang.
                prev = chunks[-1]
                merged = f"{prev.text}\n{text}"
                chunks[-1] = Chunk(prev.index, merged, prev.page, f"{header}\n{merged}")
                continue
            if not text:
                continue
            chunks.append(Chunk(len(chunks), text, section.page, f"{header}\n{text}"))
    return chunks
