import io

import pytest

from app.config import Settings
from app.rag.chunking import chunk_sections, context_header
from app.rag.extract import Section, UnsupportedDocument, clean_text, detect_kind, extract, html_to_text
from app.rag.store import point_id


def test_prisma_url_is_converted_for_asyncpg():
    settings = Settings(database_url="postgresql://u:p@localhost:5432/lms_db?schema=public", jwt_secret="x")
    assert settings.async_database_url == "postgresql+asyncpg://u:p@localhost:5432/lms_db"


@pytest.mark.parametrize(
    ("name", "url", "file_type", "expected"),
    [
        ("Bai giang.pdf", "https://res.cloudinary.com/x/raw/upload/a.pdf", "document", "pdf"),
        ("slides.PPTX", "https://x/y", None, "pptx"),
        ("de-cuong.docx", "https://x/y", None, "docx"),
        ("notes.md", "https://x/notes.md", None, "text"),
        ("video bai 1", "https://x/v.mp4", "video", "video"),
        ("anh", "https://x/a.png", None, "image"),
        ("tai lieu", "https://x/download", None, "unknown"),
    ],
)
def test_detect_kind(name, url, file_type, expected):
    assert detect_kind(name, url, file_type) == expected


def test_detect_kind_falls_back_to_content_type():
    assert detect_kind("tai lieu", "https://x/download", None, "application/pdf") == "pdf"


def test_html_lesson_content_keeps_paragraphs():
    html = "<h2>Chuẩn hóa</h2><p>Dạng chuẩn 1NF&nbsp;yêu cầu   giá trị nguyên tố.</p><script>alert(1)</script><ul><li>2NF</li><li>3NF</li></ul>"
    text = html_to_text(html)
    assert "alert" not in text
    assert text.splitlines()[0] == "Chuẩn hóa"
    assert "Dạng chuẩn 1NF yêu cầu giá trị nguyên tố." in text
    assert "2NF" in text and "3NF" in text


def test_clean_text_collapses_whitespace():
    assert clean_text("a  \t b\r\n\n\n\nc ") == "a b\n\nc"


def test_unsupported_formats_have_teacher_friendly_messages():
    with pytest.raises(UnsupportedDocument, match="Video"):
        extract("video", b"", 300)
    with pytest.raises(UnsupportedDocument, match="chưa hỗ trợ"):
        extract("unknown", b"", 300)


def test_pdf_pages_are_kept_and_scanned_pdf_is_rejected():
    import pymupdf

    doc = pymupdf.open()
    for text in ("Trang một: khái niệm RAG", "Trang hai: vector database"):
        page = doc.new_page()
        page.insert_text((72, 72), text)
    sections = extract("pdf", doc.tobytes(), 300)
    assert [s.page for s in sections] == [1, 2]
    assert "vector database" in sections[1].text

    blank = pymupdf.open()
    blank.new_page()
    with pytest.raises(UnsupportedDocument, match="OCR"):
        extract("pdf", blank.tobytes(), 300)
    with pytest.raises(UnsupportedDocument, match="vượt giới hạn"):
        extract("pdf", doc.tobytes(), 1)


def test_docx_and_pptx_extraction():
    from docx import Document
    from pptx import Presentation

    document = Document()
    document.add_paragraph("Mục tiêu môn học")
    table = document.add_table(rows=1, cols=2)
    table.rows[0].cells[0].text = "Tuần 1"
    table.rows[0].cells[1].text = "Giới thiệu"
    buffer = io.BytesIO()
    document.save(buffer)
    docx_text = extract("docx", buffer.getvalue(), 300)[0].text
    assert "Mục tiêu môn học" in docx_text and "Tuần 1 | Giới thiệu" in docx_text

    presentation = Presentation()
    slide = presentation.slides.add_slide(presentation.slide_layouts[1])
    slide.shapes.title.text = "Slide RAG"
    buffer = io.BytesIO()
    presentation.save(buffer)
    sections = extract("pptx", buffer.getvalue(), 300)
    assert sections[0].page == 1 and "Slide RAG" in sections[0].text


def test_chunks_keep_pages_and_carry_context_header():
    header = context_header("Cơ sở dữ liệu", "Bài 3", "chuong3.pdf")
    long_text = " ".join(f"Câu số {i} nói về chuẩn hóa dữ liệu." for i in range(120))
    chunks = chunk_sections([Section(long_text, page=4), Section("Trang 5 ngắn nhưng đủ dài để thành một đoạn riêng biệt.", page=5)], header, 400, 50)
    assert len(chunks) > 3
    assert all(len(c.text) <= 400 for c in chunks)
    assert [c.index for c in chunks] == list(range(len(chunks)))
    assert chunks[0].page == 4 and chunks[-1].page == 5
    assert chunks[0].embed_text.startswith("Khóa học: Cơ sở dữ liệu | Bài: Bài 3 | Nguồn: chuong3.pdf\n")
    assert not chunks[0].text.startswith("Khóa học")


def test_tiny_fragments_merge_into_previous_chunk_of_same_page():
    chunks = chunk_sections([Section("Một đoạn đủ dài về mô hình dự đoán nguy cơ bỏ học.\n\n12", page=1)], "h", 60, 0)
    assert len(chunks) == 1
    assert chunks[0].text.endswith("12")


def test_point_ids_are_deterministic():
    assert point_id("MATERIAL", "m1", 0) == point_id("MATERIAL", "m1", 0)
    assert point_id("MATERIAL", "m1", 0) != point_id("MATERIAL", "m1", 1)
    assert point_id("MATERIAL", "m1", 0) != point_id("LESSON_CONTENT", "m1", 0)
