"""Sinh câu hỏi từ tài liệu khóa học (dùng cho QUIZ_DRAFT của giảng viên và PRACTICE_SET luyện tập).

Quy trình: lấy đoạn nguồn (bài học / chủ đề) -> LLM sinh câu hỏi JSON kèm `source_ref` -> kiểm tra từng câu
(một lựa chọn đúng 1 đáp án, lựa chọn không trùng, đáp án nằm trong lựa chọn, cấm "tất cả các đáp án trên",
số chỗ trống khớp số đáp án, cặp ghép / bước sắp xếp không trùng, câu lập trình chấm được bằng stdin/stdout...)
-> loại câu trùng với ngân hàng đề / quiz của khóa (cosine e5) -> đổi sang đúng định dạng câu hỏi của lms-api.
Thiếu câu thì sinh bù đúng 1 lần.

AI soạn được 14/18 loại câu; IMAGE_CHOICE / HOTSPOT cần hình ảnh, RATING / LIKERT là câu khảo sát không có đáp án
từ tài liệu nên không nằm trong danh sách.
"""

from __future__ import annotations

import asyncio
import math
import re
import unicodedata
from dataclasses import dataclass, field
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import text

from ..config import get_settings
from ..db import connect
from ..rag.embeddings import embedder
from ..rag.retrieve import cosine, retrieve
from ..state import ModelState
from .jobs import JobContext
from .prompts import SYSTEM_PROMPT
from .source import Segment, load_lesson_source, split_text
from .structured import GenerationError, generate_json

GENERATABLE_TYPES = (
    "SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE", "YES_NO", "SHORT_ANSWER", "FILL_BLANK", "NUMERIC", "DROPDOWN",
    "MATCHING", "ORDERING", "DRAG_DROP", "ESSAY", "CODE", "FILE_UPLOAD",
)
QuestionTypeName = Literal[
    "SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE", "YES_NO", "SHORT_ANSWER", "FILL_BLANK", "NUMERIC", "DROPDOWN",
    "MATCHING", "ORDERING", "DRAG_DROP", "ESSAY", "CODE", "FILE_UPLOAD",
]
TYPE_LABELS = {
    "SINGLE_CHOICE": "một lựa chọn đúng", "MULTIPLE_CHOICE": "nhiều lựa chọn đúng", "TRUE_FALSE": "đúng/sai",
    "YES_NO": "có/không", "SHORT_ANSWER": "trả lời ngắn", "FILL_BLANK": "điền vào chỗ trống", "NUMERIC": "đáp án là một số",
    "DROPDOWN": "chọn đáp án thả xuống cho từng chỗ trống", "MATCHING": "ghép cặp", "ORDERING": "sắp xếp thứ tự",
    "DRAG_DROP": "kéo thả mục vào nhóm", "ESSAY": "tự luận, chấm tay", "CODE": "lập trình chấm bằng test case",
    "FILE_UPLOAD": "bài thực hành nộp tệp, chấm tay",
}
# Lời dặn riêng từng loại, chỉ đưa vào prompt những loại có trong lượt gọi.
TYPE_RULES = {
    "SINGLE_CHOICE": "SINGLE_CHOICE: {options} lựa chọn ngắn gọn, không trùng nhau, phương án nhiễu hợp lý; `correct` là văn bản CHÍNH XÁC "
                     "của lựa chọn đúng (đúng 1). Không dùng “Tất cả các đáp án trên”, “Cả A và B”.",
    "MULTIPLE_CHOICE": "MULTIPLE_CHOICE: {options} lựa chọn, `correct` gồm 2 lựa chọn đúng trở lên nhưng không phải tất cả; "
                       "không dùng “Tất cả các đáp án trên”.",
    "TRUE_FALSE": 'TRUE_FALSE: `answer` là "true" hoặc "false".',
    "YES_NO": 'YES_NO: câu hỏi dạng có/không, `answer` là "yes" hoặc "no".',
    "SHORT_ANSWER": "SHORT_ANSWER: `accepted_answers` gồm 1–3 cách viết đúng, mỗi cách ≤ 5 từ.",
    "FILL_BLANK": "FILL_BLANK: nội dung có 1–3 chỗ trống, mỗi chỗ viết là ____ ; `blanks` có đúng một phần tử cho mỗi chỗ trống theo thứ tự, "
                  "mỗi phần tử có `accepted_answers` (từ/cụm từ điền vào).",
    "NUMERIC": "NUMERIC: câu tính toán có đáp án là một số; `value` là số đó, `tolerance` là sai số chấp nhận (0 nếu phải đúng tuyệt đối), "
               "`unit` là đơn vị nếu có.",
    "DROPDOWN": "DROPDOWN: nội dung có 1–3 chỗ trống ____ ; `blanks` mỗi phần tử có `options` (3–4 lựa chọn) và `correct` là văn bản "
                "CHÍNH XÁC của lựa chọn đúng.",
    "MATCHING": "MATCHING: `pairs` gồm 3–6 cặp {{left, right}} ghép đúng, không trùng; `distractors` 0–2 vế phải gây nhiễu.",
    "ORDERING": "ORDERING: `items` gồm 3–6 bước/mục viết theo ĐÚNG thứ tự.",
    "DRAG_DROP": "DRAG_DROP: `groups` gồm 2–4 nhóm {{zone, items}}; mỗi nhóm 1–4 mục thuộc về nhóm đó, các mục không trùng nhau.",
    "ESSAY": "ESSAY: câu hỏi mở cần lập luận; `rubric` gồm 2–5 tiêu chí chấm; `explanation` là gợi ý đáp án.",
    "CODE": 'CODE: bài lập trình nhỏ đọc stdin, in stdout; `language` = "{language}", `starter_code` là khung mã (có thể rỗng), '
            "`test_cases` gồm 2–4 phần tử {{stdin, expected_output}} mà lời giải đúng chắc chắn in ra; `explanation` là hướng giải. "
            "Bộ chấm chạy MỘT tệp mã, không mạng, chỉ có thư viện chuẩn, rồi so stdout với `expected_output` từng ký tự, nên bắt buộc: "
            "(1) đề là chương trình hoàn chỉnh đọc dữ liệu từ stdin và in kết quả; nếu yêu cầu viết hàm thì ghi rõ chương trình đọc input, "
            "gọi hàm và in giá trị trả về; "
            "(2) chỉ dùng thư viện chuẩn của ngôn ngữ, KHÔNG numpy, pandas, scipy, requests...; KHÔNG đọc/ghi tệp (.csv, .txt...): "
            "dữ liệu dạng bảng thì đưa qua stdin; "
            "(3) `content` mô tả chính xác định dạng đầu vào và đầu ra (mỗi giá trị trên dòng nào, phân cách bằng gì); "
            "(4) kết quả là số thực thì `content` phải chốt “làm tròn đúng k chữ số thập phân” và mọi `expected_output` in đủ k chữ số "
            "(ví dụ k = 4: 0.8100, 0.7290); "
            "(5) Java / Kotlin dùng lớp chính tên Main; "
            "(6) tự tính `expected_output` cẩn thận theo đúng định dạng đã chốt.",
    "FILE_UPLOAD": "FILE_UPLOAD: bài thực hành sinh viên làm rồi nộp tệp (báo cáo, mã nguồn...); `rubric` gồm 2–5 tiêu chí chấm.",
}
CODE_LANGUAGES = ("javascript", "typescript", "python", "java", "c", "cpp", "csharp", "go", "rust", "kotlin")
# Bộ chấm Code của lms-api (code-runner.service.ts) chạy đúng một tệp mã trong image gốc của ngôn ngữ (không mạng,
# không thư viện ngoài, không tệp dữ liệu) rồi so stdout với expectedOutput từng ký tự. Câu vi phạm các điều này thì
# không lời giải nào chấm đúng, nên loại ngay khi sinh.
CODE_EXTERNAL_LIB = re.compile(
    r"\b(?:numpy|pandas|scipy|sklearn|scikit-learn|matplotlib|seaborn|tensorflow|torch|keras|requests|opencv|cv2|lodash|axios|boost)\b"
    r"|\bimport\s+(?:np|pd)\b|\b(?:np|pd)\.\w+\(",
    re.IGNORECASE,
)
CODE_FILE_IO = re.compile(
    r"\b[\w-]+\.(?:csv|tsv|txt|json|xlsx?|xml|dat|db|sqlite)\b"
    r"|\b(?:fopen|ifstream|ofstream|FileReader|FileWriter|FileInputStream|read_csv|readFileSync|ReadAllText)\b|(?<![\w.])open\s*\(",
    re.IGNORECASE,
)
CODE_INPUT_WORDS = ("stdin", "dau vao", "du lieu vao", "input", "nhap", "doc vao", "doc tu")
CODE_OUTPUT_WORDS = ("stdout", "in ra", "dau ra", "output", "xuat ra", "in ket qua", "in gia tri")
CODE_DECIMAL = re.compile(r"(?<![\w.])-?\d+\.(\d+)(?![\w.])")
CODE_DECIMAL_RULE = ("chu so thap phan", "lam tron", "decimal")
CODE_MAIN_CLASS = re.compile(r"\bclass\s+Main\b|\bobject\s+Main\b|\bfun\s+main\s*\(")
DIFFICULTIES = ("EASY", "MEDIUM", "HARD")
BLOOM_LEVELS = ("REMEMBER", "UNDERSTAND", "APPLY", "ANALYZE", "EVALUATE", "CREATE")
BANNED_OPTIONS = (
    "tat ca cac dap an", "tat ca dap an", "tat ca deu dung", "tat ca deu sai", "ca a va b", "ca hai dap an", "khong co dap an nao",
    "khong dap an nao", "all of the above", "none of the above", "both a and b",
)
CONTEXT_CHARS = 22_000
CHUNK_CHARS = 1_500
MAX_PER_CALL = 10
BLANK = re.compile(r"_{3,}")
SOURCE_MARK = re.compile(r"\s*[\[(](?:Nguồn:\s*)?S\d+(?:\s*,\s*S\d+)*[\])]", re.IGNORECASE)
# LLM đôi khi viết mã đoạn không có ngoặc: "Theo tài liệu S1, ..." → "Theo tài liệu, ...".
SOURCE_REF = re.compile(r"\b(tài liệu|đoạn|nguồn)\s+S\d+(?:\s*(?:,|và)\s*S\d+)*\b", re.IGNORECASE)
VECTOR_CACHE_SIZE = 5000

# Vector của câu hỏi đã có (theo nội dung) để không phải embed lại toàn bộ ngân hàng đề ở mỗi tác vụ.
_vector_cache: dict[str, list[float]] = {}


class GenBlank(BaseModel):
    accepted_answers: list[str] = Field(default_factory=list, max_length=8)
    options: list[str] = Field(default_factory=list, max_length=8)
    correct: str | None = Field(default=None, max_length=300)


class GenPair(BaseModel):
    left: str = Field(max_length=300)
    right: str = Field(max_length=300)


class GenGroup(BaseModel):
    zone: str = Field(max_length=200)
    items: list[str] = Field(default_factory=list, max_length=8)


class GenTest(BaseModel):
    stdin: str = Field(default="", max_length=2000)
    expected_output: str = Field(default="", max_length=2000)


class GenQuestion(BaseModel):
    type: QuestionTypeName
    content: str = Field(min_length=5, max_length=2000)
    options: list[str] = Field(default_factory=list, max_length=8)
    correct: list[str] = Field(default_factory=list, max_length=8)
    answer: str | None = Field(default=None, max_length=20)
    accepted_answers: list[str] = Field(default_factory=list, max_length=8)
    explanation: str = Field(default="", max_length=2000)
    difficulty: Literal["EASY", "MEDIUM", "HARD"] = "MEDIUM"
    bloom_level: Literal["REMEMBER", "UNDERSTAND", "APPLY", "ANALYZE", "EVALUATE", "CREATE"] = "UNDERSTAND"
    source_ref: str | None = Field(default=None, max_length=20)
    blanks: list[GenBlank] = Field(default_factory=list, max_length=6)
    value: float | None = None
    tolerance: float = Field(default=0, ge=0)
    unit: str | None = Field(default=None, max_length=30)
    pairs: list[GenPair] = Field(default_factory=list, max_length=10)
    distractors: list[str] = Field(default_factory=list, max_length=4)
    items: list[str] = Field(default_factory=list, max_length=10)
    groups: list[GenGroup] = Field(default_factory=list, max_length=6)
    rubric: list[str] = Field(default_factory=list, max_length=8)
    language: str | None = Field(default=None, max_length=20)
    starter_code: str = Field(default="", max_length=4000)
    test_cases: list[GenTest] = Field(default_factory=list, max_length=6)

    @model_validator(mode="before")
    @classmethod
    def _content_alias(cls, data: Any) -> Any:
        # Mô hình đôi khi đặt nội dung câu hỏi ở khóa "question" / "text" thay vì "content".
        if isinstance(data, dict) and not data.get("content"):
            for key in ("question", "text", "stem"):
                if isinstance(data.get(key), str) and data[key].strip():
                    return {**data, "content": data[key]}
        return data

    @field_validator("correct", "accepted_answers", "distractors", "rubric", "items", mode="before")
    @classmethod
    def _scalar_to_list(cls, value: Any) -> Any:
        # Câu một đáp án hay được trả về dạng "B" / 1 thay vì ["B"]: nhận luôn thay vì bắt AI gọi lại cả lô.
        if value is None:
            return []
        if isinstance(value, (str, int, float)) and not isinstance(value, bool):
            return [str(value)]
        return value


class GenBatch(BaseModel):
    questions: list[GenQuestion] = Field(min_length=1, max_length=MAX_PER_CALL + 5)


@dataclass
class Slot:
    """Yêu cầu cho một nhóm câu: số câu, loại cho phép, độ khó / Bloom (None = AI tự phân bổ), chủ đề, điểm."""

    count: int
    types: list[str]
    difficulty: str | None = None
    bloom: str | None = None
    topic_id: str | None = None
    topic_name: str | None = None
    points: float = 1.0

    def describe(self) -> str:
        parts = [f"{self.count} câu", "loại " + " hoặc ".join(f"{t} ({TYPE_LABELS[t]})" for t in self.types)]
        if self.difficulty:
            parts.append(f"độ khó {self.difficulty}")
        if self.bloom:
            parts.append(f"mức Bloom {self.bloom}")
        if self.topic_name:
            parts.append(f"chủ đề “{self.topic_name}”")
        return ", ".join(parts)


@dataclass
class GenerationStyle:
    """Tùy chọn chung của một lượt sinh: ngôn ngữ, số lựa chọn trắc nghiệm, ngôn ngữ lập trình, lời dặn thêm."""

    language: str = "vi"
    option_count: int = 4
    code_language: str = "python"
    instructions: str = ""


@dataclass
class SourceChunk:
    ref: str
    text: str
    title: str
    page: int | None = None
    lesson_id: str | None = None
    material_id: str | None = None

    def info(self) -> dict[str, Any]:
        return {"ref": self.ref, "title": self.title, "page": self.page, "lesson_id": self.lesson_id, "material_id": self.material_id,
                "snippet": self.text[:300]}


@dataclass
class Outcome:
    questions: list[dict[str, Any]] = field(default_factory=list)
    rejected: list[dict[str, str]] = field(default_factory=list)


# ---------------------------------------------------------------- kiểm tra + chuyển đổi (thuần, có unit test)


def norm(value: str) -> str:
    """Chuẩn hóa để so trùng: bỏ dấu, chữ thường, gộp khoảng trắng, bỏ dấu câu cuối."""
    folded = unicodedata.normalize("NFD", value.replace("đ", "d").replace("Đ", "D"))
    folded = "".join(ch for ch in folded if unicodedata.category(ch) != "Mn").lower()
    return re.sub(r"\s+", " ", folded).strip().rstrip(".;:!?").strip()


def _option_issue(options: list[str]) -> str | None:
    cleaned = [option.strip() for option in options]
    if len(cleaned) < 3 or len(cleaned) > 6:
        return "Cần 3–6 lựa chọn."
    if any(not option for option in cleaned):
        return "Có lựa chọn rỗng."
    if len({norm(option) for option in cleaned}) != len(cleaned):
        return "Các lựa chọn bị trùng nhau."
    if any(any(banned in norm(option) for banned in BANNED_OPTIONS) for option in cleaned):
        return "Không dùng lựa chọn kiểu “Tất cả các đáp án trên”."
    return None


def _distinct(values: list[str]) -> bool:
    cleaned = [value.strip() for value in values]
    return all(cleaned) and len({norm(value) for value in cleaned}) == len(cleaned)


def _blank_issue(question: GenQuestion) -> str | None:
    """FILL_BLANK theo `blanks` và DROPDOWN: số “____” phải bằng số phần tử `blanks` (1–4)."""
    holes = len(BLANK.findall(question.content))
    if not 1 <= len(question.blanks) <= 4 or holes != len(question.blanks):
        return "Số chỗ trống “____” phải bằng số đáp án (1–4 chỗ)."
    for blank in question.blanks:
        if question.type == "DROPDOWN":
            if not 2 <= len(blank.options) <= 6 or not _distinct(blank.options):
                return "Mỗi chỗ chọn cần 2–6 lựa chọn không trùng nhau."
            if norm(blank.correct or "") not in {norm(option) for option in blank.options}:
                return "Đáp án của chỗ chọn không nằm trong các lựa chọn."
        else:
            answers = [answer.strip() for answer in blank.accepted_answers if answer.strip()]
            if not answers:
                return "Thiếu đáp án chấp nhận được."
            if any(len(answer) > 80 for answer in answers):
                return "Đáp án trả lời ngắn quá dài (tối đa 80 ký tự)."
    return None


def _code_issue(question: GenQuestion) -> str | None:
    """Câu lập trình mà bộ chấm tự động không chấm đúng được (xem CODE_EXTERNAL_LIB ở trên)."""
    language = (question.language or "").lower()
    if language not in CODE_LANGUAGES:
        return "Ngôn ngữ lập trình không được hỗ trợ."
    cases = [case for case in question.test_cases if case.expected_output.strip()]
    if not 2 <= len(cases) <= 5:
        return "Câu lập trình cần 2–5 test case có kết quả mong đợi."
    code_text = f"{question.content}\n{question.starter_code}"
    if CODE_EXTERNAL_LIB.search(code_text):
        return "Câu lập trình dùng thư viện ngoài (numpy, pandas...) mà bộ chấm không có."
    if CODE_FILE_IO.search(code_text):
        return "Câu lập trình đọc / ghi tệp; bộ chấm chỉ đưa dữ liệu qua stdin."
    content = norm(question.content)
    if not any(word in content for word in CODE_INPUT_WORDS) or not any(word in content for word in CODE_OUTPUT_WORDS):
        return "Câu lập trình phải nói rõ đọc gì từ stdin và in gì ra."
    decimals = {len(match) for case in cases for match in CODE_DECIMAL.findall(case.expected_output)}
    if decimals and (len(decimals) > 1 or not any(word in content for word in CODE_DECIMAL_RULE)):
        # Bộ chấm so chuỗi: 0.81 và 0.8100 là hai kết quả khác nhau, nên đề phải chốt số chữ số và mọi test in đúng số đó.
        return "Kết quả số thực phải chốt số chữ số thập phân trong đề và mọi test case in đúng số chữ số đó."
    if language in ("java", "kotlin") and question.starter_code.strip() and not CODE_MAIN_CLASS.search(question.starter_code):
        return "Mã khởi tạo Java / Kotlin phải có lớp chính tên Main."
    return None


def validate(question: GenQuestion, *, allowed_types: list[str], refs: set[str]) -> str | None:
    """Lý do loại câu hỏi (tiếng Việt), hoặc None nếu hợp lệ."""
    if question.type not in allowed_types:
        return f"Loại {question.type} không nằm trong các loại được yêu cầu."
    if len(question.content.strip()) < 10:
        return "Nội dung câu hỏi quá ngắn."
    if len(question.explanation.strip()) < 10:
        return "Thiếu giải thích đáp án."
    if refs and (question.source_ref or "").strip().upper() not in refs:
        return "Không chỉ ra đoạn tài liệu làm căn cứ."
    if question.type in ("SINGLE_CHOICE", "MULTIPLE_CHOICE"):
        issue = _option_issue(question.options)
        if issue:
            return issue
        keys = {norm(option) for option in question.options}
        correct = {norm(value) for value in question.correct}
        if not correct or not correct <= keys:
            return "Đáp án đúng không nằm trong các lựa chọn."
        if question.type == "SINGLE_CHOICE" and len(correct) != 1:
            return "Câu một lựa chọn phải có đúng 1 đáp án đúng."
        if question.type == "MULTIPLE_CHOICE" and len(correct) >= len(keys):
            return "Câu nhiều lựa chọn không được đúng tất cả các lựa chọn."
        return None
    if question.type == "TRUE_FALSE":
        return None if norm(question.answer or "") in ("true", "false", "dung", "sai") else "Câu đúng/sai thiếu đáp án."
    if question.type == "YES_NO":
        return None if norm(question.answer or "") in ("yes", "no", "co", "khong") else "Câu có/không thiếu đáp án."
    if question.type == "NUMERIC":
        return None if question.value is not None and math.isfinite(question.value) else "Câu số thiếu đáp án là một con số."
    if question.type == "DROPDOWN" or (question.type == "FILL_BLANK" and question.blanks):
        return _blank_issue(question)
    if question.type == "MATCHING":
        lefts = [pair.left for pair in question.pairs]
        rights = [pair.right for pair in question.pairs] + question.distractors
        if not 3 <= len(question.pairs) <= 8 or not _distinct(lefts) or not _distinct(rights):
            return "Câu ghép cặp cần 3–8 cặp, các vế không trùng nhau."
        return None
    if question.type == "ORDERING":
        return None if 3 <= len(question.items) <= 8 and _distinct(question.items) else "Câu sắp xếp cần 3–8 mục không trùng nhau."
    if question.type == "DRAG_DROP":
        items = [item for group in question.groups for item in group.items]
        if (not 2 <= len(question.groups) <= 5 or any(not group.items for group in question.groups)
                or not _distinct([group.zone for group in question.groups]) or not 3 <= len(items) <= 12 or not _distinct(items)):
            return "Câu kéo thả cần 2–5 nhóm, mỗi nhóm ít nhất 1 mục, các mục không trùng nhau."
        return None
    if question.type in ("ESSAY", "FILE_UPLOAD"):
        rubric = [item for item in question.rubric if item.strip()]
        return None if 2 <= len(rubric) <= 6 else "Cần 2–6 tiêu chí chấm."
    if question.type == "CODE":
        return _code_issue(question)
    answers = [answer.strip() for answer in question.accepted_answers if answer.strip()]
    if not answers:
        return "Thiếu đáp án chấp nhận được."
    if any(len(answer) > 80 for answer in answers):
        return "Đáp án trả lời ngắn quá dài (tối đa 80 ký tự)."
    if question.type == "FILL_BLANK" and len(BLANK.findall(question.content)) != 1:
        return "Câu điền khuyết phải có đúng một chỗ trống “____”."
    return None


def clean(value: str) -> str:
    """Bỏ mã đoạn nguồn ([S1]) mà LLM đôi khi chèn vào nội dung / giải thích."""
    return SOURCE_REF.sub(r"\1", SOURCE_MARK.sub("", value)).strip()


def to_contract(question: GenQuestion, *, points: float, topic_id: str | None, source: SourceChunk | None) -> dict[str, Any]:
    """Đổi sang đúng các trường của questionInputSchema (lms-api) + ai_source."""
    base: dict[str, Any] = {
        "type": question.type,
        "content": clean(question.content),
        "explanation": clean(question.explanation),
        "points": points,
        "difficulty": question.difficulty,
        "bloom_level": question.bloom_level,
        "topic_id": topic_id,
        "options": [],
        "interaction_config": {},
        "grading_config": {},
        "ai_source": source.info() if source else None,
    }
    if question.type in ("SINGLE_CHOICE", "MULTIPLE_CHOICE"):
        options = [{"id": chr(65 + index), "text": option.strip()} for index, option in enumerate(question.options)]
        correct = {norm(value) for value in question.correct}
        ids = [option["id"] for option in options if norm(option["text"]) in correct]
        base["options"] = options
        if question.type == "SINGLE_CHOICE":
            base["answer_key"] = {"optionId": ids[0]}
        else:
            base["answer_key"] = {"optionIds": ids}
            base["grading_config"] = {"mode": "PARTIAL_WITH_PENALTY"}
    elif question.type == "TRUE_FALSE":
        base["answer_key"] = {"value": "true" if norm(question.answer or "") in ("true", "dung") else "false"}
    elif question.type == "YES_NO":
        base["answer_key"] = {"value": "yes" if norm(question.answer or "") in ("yes", "co") else "no"}
    elif question.type == "NUMERIC":
        unit = (question.unit or "").strip()
        base["answer_key"] = {"value": question.value, **({"unit": unit} if unit else {})}
        base["interaction_config"] = {"unitLabel": unit} if unit else {}
        base["grading_config"] = {"absoluteTolerance": question.tolerance, "relativeTolerance": 0}
    elif question.type == "DROPDOWN" or (question.type == "FILL_BLANK" and question.blanks):
        base["content"] = _number_blanks(base["content"])
        ids = [f"blank-{index + 1}" for index in range(len(question.blanks))]
        if question.type == "DROPDOWN":
            blanks, selections = [], {}
            for index, (blank_id, blank) in enumerate(zip(ids, question.blanks)):
                options = [{"id": chr(65 + i), "text": option.strip()} for i, option in enumerate(blank.options)]
                blanks.append({"id": blank_id, "label": f"({index + 1})", "options": options})
                selections[blank_id] = next(option["id"] for option in options if norm(option["text"]) == norm(blank.correct or ""))
            base["interaction_config"] = {"blanks": blanks}
            base["answer_key"] = {"selections": selections}
            base["grading_config"] = {"partialCredit": True}
        else:
            base["interaction_config"] = {"blanks": [{"id": blank_id, "text": "", "label": f"({index + 1})"} for index, blank_id in enumerate(ids)]}
            base["answer_key"] = {"blanks": [
                {"id": blank_id, "acceptedAnswers": list(dict.fromkeys(answer.strip() for answer in blank.accepted_answers if answer.strip()))}
                for blank_id, blank in zip(ids, question.blanks)
            ]}
            base["grading_config"] = {"caseSensitive": False, "accentSensitive": True, "collapseWhitespace": True}
    elif question.type == "MATCHING":
        rights = [{"id": f"r{i + 1}", "text": pair.right.strip()} for i, pair in enumerate(question.pairs)]
        rights += [{"id": f"x{i + 1}", "text": extra.strip()} for i, extra in enumerate(question.distractors) if extra.strip()]
        base["interaction_config"] = {
            "leftItems": [{"id": f"l{i + 1}", "text": pair.left.strip()} for i, pair in enumerate(question.pairs)],
            "rightItems": sorted(rights, key=lambda item: norm(item["text"])),
        }
        base["answer_key"] = {"pairs": [{"leftId": f"l{i + 1}", "rightId": f"r{i + 1}"} for i in range(len(question.pairs))]}
        base["grading_config"] = {"partialCredit": True}
    elif question.type == "ORDERING":
        items = [{"id": f"s{i + 1}", "text": item.strip()} for i, item in enumerate(question.items)]
        base["interaction_config"] = {"items": _shuffled(items)}
        base["answer_key"] = {"order": [item["id"] for item in items]}
        base["grading_config"] = {"partialCredit": True}
    elif question.type == "DRAG_DROP":
        zones = [{"id": f"z{i + 1}", "text": group.zone.strip()} for i, group in enumerate(question.groups)]
        items, placements = [], []
        for zone, group in zip(zones, question.groups):
            for item in group.items:
                item_id = f"d{len(items) + 1}"
                items.append({"id": item_id, "text": item.strip()})
                placements.append({"itemId": item_id, "zoneId": zone["id"]})
        base["interaction_config"] = {"items": sorted(items, key=lambda item: norm(item["text"])), "zones": zones}
        base["answer_key"] = {"placements": placements}
        base["grading_config"] = {"partialCredit": True}
    elif question.type in ("ESSAY", "FILE_UPLOAD"):
        base["answer_key"] = {}
        base["interaction_config"] = ({"minWords": 50, "maxWords": 400} if question.type == "ESSAY"
                                      else {"allowedExtensions": ["pdf", "docx", "zip"], "maxSizeMb": 20})
        base["grading_config"] = {"mode": "MANUAL", "rubric": [item.strip() for item in question.rubric if item.strip()]}
    elif question.type == "CODE":
        cases = [case for case in question.test_cases if case.expected_output.strip()]
        base["answer_key"] = {}
        base["interaction_config"] = {"languages": [(question.language or "python").lower()],
                                      **({"starterCode": question.starter_code} if question.starter_code.strip() else {})}
        base["grading_config"] = {"mode": "EXTERNAL", "testCases": [
            {"stdin": case.stdin, "expectedOutput": case.expected_output, "weight": 1, "hidden": index > 0} for index, case in enumerate(cases)
        ]}
    else:
        answers = list(dict.fromkeys(answer.strip() for answer in question.accepted_answers if answer.strip()))
        base["grading_config"] = {"caseSensitive": False, "accentSensitive": True, "collapseWhitespace": True}
        if question.type == "SHORT_ANSWER":
            base["answer_key"] = {"acceptedAnswers": answers}
        else:
            base["content"] = BLANK.sub("____", base["content"])
            base["interaction_config"] = {"blanks": [{"id": "blank-1", "text": "", "label": "Chỗ trống 1"}]}
            base["answer_key"] = {"blanks": [{"id": "blank-1", "acceptedAnswers": answers}]}
    return base


def _number_blanks(content: str) -> str:
    """“____” thứ i -> “___(i)___” để khớp nhãn chỗ trống (1), (2)... như các đề mẫu."""
    counter = iter(range(1, 100))
    return BLANK.sub(lambda _match: f"___({next(counter)})___", content)


def _shuffled(items: list[dict[str, str]]) -> list[dict[str, str]]:
    """Xếp theo chữ cái; nếu vô tình trùng đúng thứ tự đáp án thì xoay vòng để không lộ lời giải."""
    ordered = sorted(items, key=lambda item: norm(item["text"]))
    return ordered[1:] + ordered[:1] if ordered == items else ordered


def split_counts(total: int, weights: dict[str, float]) -> dict[str, int]:
    """Chia `total` câu theo tỷ lệ (phương pháp phần dư lớn nhất)."""
    if total <= 0 or not weights:
        return {}
    weight_sum = sum(weights.values()) or 1
    raw = {key: total * value / weight_sum for key, value in weights.items()}
    counts = {key: math.floor(value) for key, value in raw.items()}
    for key in sorted(raw, key=lambda k: raw[k] - counts[k], reverse=True)[: total - sum(counts.values())]:
        counts[key] += 1
    return {key: value for key, value in counts.items() if value > 0}


def duplicates(candidates: list[list[float]], existing: list[list[float]], threshold: float) -> list[float]:
    """Độ giống lớn nhất của từng câu mới với câu đã có và với các câu mới đứng trước nó."""
    result = []
    for index, vector in enumerate(candidates):
        pool = existing + candidates[:index]
        result.append(max((cosine(vector, other) for other in pool), default=0.0))
    return result


# ---------------------------------------------------------------- nguồn + gọi LLM


async def gather_sources(course_id: str, lesson_ids: list[str], topic_names: list[str]) -> list[SourceChunk]:
    segments: list[tuple[Segment, str]] = []
    for lesson_id in lesson_ids:
        source = await load_lesson_source(lesson_id)
        if source:
            segments.extend((segment, source.title if segment.label == "Bài học" else segment.label) for segment in source.segments)
    for topic_name in topic_names if ModelState.ready.is_set() else []:
        try:
            hits = await retrieve(topic_name, [course_id], limit=max(3, 8 // len(topic_names)))
        except Exception:  # noqa: BLE001 - Qdrant lỗi: vẫn dùng nội dung các bài đã chọn
            hits = []
        for hit in hits:
            if (hit.dense_score or 0) >= get_settings().rag_min_dense:
                title = hit.source_title if hit.source_type == "MATERIAL" else (hit.lesson_title or hit.source_title)
                segments.append((Segment(hit.text, hit.source_title, hit.page, hit.material_id, hit.lesson_id), title))
    chunks: list[SourceChunk] = []
    seen: set[str] = set()
    used = 0
    for segment, title in segments:
        for piece in split_text(segment.text, CHUNK_CHARS):
            key = norm(piece)[:200]
            if key in seen or used + len(piece) > CONTEXT_CHARS:
                continue
            seen.add(key)
            used += len(piece)
            chunks.append(SourceChunk(f"S{len(chunks) + 1}", piece, title, segment.page, segment.lesson_id, segment.material_id))
    return chunks


async def existing_vectors(course_id: str) -> list[list[float]]:
    """Câu hỏi đã có trong khóa (quiz + ngân hàng đề), tối đa 400 câu gần nhất, để loại câu AI sinh bị trùng."""
    async with connect() as conn:
        rows = (await conn.execute(
            text(
                """
                (SELECT q.content, q.updated_at AS at FROM questions q JOIN quizzes z ON z.id = q.quiz_id LEFT JOIN lessons l ON l.id = z.lesson_id
                 WHERE COALESCE(z.course_id, l.course_id) = :c AND q.is_active)
                UNION ALL
                (SELECT r.content, r.created_at AS at FROM question_bank_revisions r JOIN question_bank_items i ON i.id = r.item_id
                 WHERE i.course_id = :c AND NOT i.is_archived AND r.version = i.current_version)
                ORDER BY at DESC LIMIT 400
                """
            ),
            {"c": course_id},
        )).scalars().all()
    texts = [value for value in rows if value and value.strip()]
    if not texts or not ModelState.ready.is_set():
        return []
    missing = [value for value in dict.fromkeys(texts) if value not in _vector_cache]
    if missing:
        for value, vector in zip(missing, await asyncio.to_thread(embedder().embed_passages, missing)):
            if len(_vector_cache) >= VECTOR_CACHE_SIZE:
                _vector_cache.pop(next(iter(_vector_cache)))
            _vector_cache[value] = vector
    return [_vector_cache[value] for value in texts if value in _vector_cache]


def _prompt(slots: list[Slot], chunks: list[SourceChunk], avoid: list[str], language_note: str, style: GenerationStyle | None = None) -> str:
    style = style or GenerationStyle()
    types = list(dict.fromkeys(t for slot in slots for t in slot.types))
    rules = "\n".join("- " + TYPE_RULES[t].format(options=style.option_count, language=style.code_language) for t in types)
    extra = f"\n- Yêu cầu thêm của giảng viên: {style.instructions.strip()}" if style.instructions.strip() else ""
    sources = "\n\n".join(f"[{chunk.ref}] ({chunk.title}{f', trang {chunk.page}' if chunk.page else ''})\n{chunk.text}" for chunk in chunks)
    avoid_text = ("\nKHÔNG lặp lại các câu sau:\n" + "\n".join(f"- {item[:200]}" for item in avoid[:30])) if avoid else ""
    return (
        "Soạn câu hỏi kiểm tra cho sinh viên đại học dựa DUY NHẤT vào các đoạn tài liệu bên dưới.\n"
        "Yêu cầu:\n" + "\n".join(f"- {slot.describe()}" for slot in slots) + "\n"
        "Quy tắc:\n"
        "- Mỗi câu phải trả lời được từ đúng một đoạn nguồn; ghi mã đoạn đó vào `source_ref` (ví dụ \"S2\").\n"
        f"{rules}\n"
        "- Chỉ điền các trường dành cho loại câu đó; các trường khác để trống / null.\n"
        "- `explanation`: 1–3 câu giải thích vì sao đáp án đúng, dựa trên tài liệu.\n"
        "- `difficulty` ∈ EASY/MEDIUM/HARD, `bloom_level` ∈ REMEMBER/UNDERSTAND/APPLY/ANALYZE/EVALUATE/CREATE, đúng với yêu cầu.\n"
        f"- {language_note}{extra}{avoid_text}\n"
        'Cấu trúc JSON: {"questions": [{"type": "SINGLE_CHOICE", "content": "...", "options": ["..."], "correct": ["..."], "answer": null, '
        '"accepted_answers": [], "blanks": [], "value": null, "tolerance": 0, "unit": null, "pairs": [], "distractors": [], "items": [], '
        '"groups": [], "rubric": [], "language": null, "starter_code": "", "test_cases": [], '
        '"explanation": "...", "difficulty": "MEDIUM", "bloom_level": "UNDERSTAND", "source_ref": "S1"}]}\n\n'
        f"ĐOẠN TÀI LIỆU:\n{sources}"
    )


def _match_slot(question: GenQuestion, slots: list[Slot], used: dict[int, int]) -> int | None:
    """Gán câu vào nhóm yêu cầu còn thiếu: ưu tiên khớp loại + độ khó + Bloom, rồi nới dần."""
    for strict in (3, 2, 1):
        for index, slot in enumerate(slots):
            if used.get(index, 0) >= slot.count or question.type not in slot.types:
                continue
            if strict >= 2 and slot.difficulty and slot.difficulty != question.difficulty:
                continue
            if strict >= 3 and slot.bloom and slot.bloom != question.bloom_level:
                continue
            return index
    return None


async def generate_questions(
    ctx: JobContext, *, course_id: str, slots: list[Slot], chunks: list[SourceChunk], start: int = 20, end: int = 90,
    style: GenerationStyle | None = None,
) -> Outcome:
    if not chunks:
        raise GenerationError("Không tìm thấy nội dung tài liệu để soạn câu hỏi. Hãy chọn bài học có nội dung hoặc tài liệu đã xử lý.")
    requested = sum(slot.count for slot in slots)
    threshold = get_settings().quiz_dedupe_similarity
    existing = await existing_vectors(course_id)
    refs = {chunk.ref for chunk in chunks}
    by_ref = {chunk.ref: chunk for chunk in chunks}
    outcome = Outcome()
    used: dict[int, int] = {}
    accepted_texts: list[str] = []
    accepted_vectors: list[list[float]] = []
    for round_index in range(2):  # lượt đầu + 1 lượt sinh bù
        missing = [Slot(slot.count - used.get(i, 0), slot.types, slot.difficulty, slot.bloom, slot.topic_id, slot.topic_name, slot.points)
                   for i, slot in enumerate(slots) if slot.count - used.get(i, 0) > 0]
        if not missing:
            break
        batches: list[list[Slot]] = []
        current: list[Slot] = []
        for slot in missing:
            if current and sum(s.count for s in current) + slot.count > MAX_PER_CALL:
                batches.append(current)
                current = []
            current.append(slot)
        batches.append(current)
        for batch_index, batch in enumerate(batches):
            note = ("Write every question, option and explanation in English." if style and style.language == "en"
                    else "Viết tiếng Việt, giữ nguyên thuật ngữ chuyên ngành/tiếng Anh như trong tài liệu.")
            if round_index:
                note += " Đây là lượt bổ sung: các câu trước bị loại vì sai định dạng hoặc trùng, hãy viết câu khác hẳn."
            result = await generate_json(
                [{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": _prompt(batch, chunks, accepted_texts, note, style)}],
                GenBatch,
                feature=ctx.spec.feature,
                user_id=ctx.job["requested_by"],
                course_id=course_id,
                stats=ctx.stats,
                temperature=0.5,
                max_tokens=12000,
            )
            fresh: list[tuple[GenQuestion, int]] = []
            for question in result.questions:
                reason = validate(question, allowed_types=sorted({t for s in slots for t in s.types}), refs=refs)
                slot_index = None if reason else _match_slot(question, slots, used)
                if reason is None and slot_index is None:
                    reason = "Vượt số câu yêu cầu cho loại / độ khó này."
                if reason:
                    outcome.rejected.append({"content": question.content[:300], "reason": reason})
                    continue
                used[slot_index] = used.get(slot_index, 0) + 1
                fresh.append((question, slot_index))
            if fresh and ModelState.ready.is_set():
                vectors = await asyncio.to_thread(embedder().embed_passages, [q.content for q, _ in fresh])
                scores = duplicates(vectors, existing + accepted_vectors, threshold)
            else:
                vectors, scores = [[] for _ in fresh], [0.0 for _ in fresh]
            for (question, slot_index), vector, score in zip(fresh, vectors, scores):
                if score > threshold:
                    used[slot_index] -= 1
                    accepted_texts.append(question.content)  # lượt sinh bù được dặn tránh cả câu bị trùng
                    outcome.rejected.append({"content": question.content[:300], "reason": f"Trùng với câu đã có (độ giống {score:.2f})."})
                    continue
                slot = slots[slot_index]
                outcome.questions.append(to_contract(question, points=slot.points, topic_id=slot.topic_id, source=by_ref.get((question.source_ref or "").upper())))
                accepted_texts.append(question.content)
                if vector:
                    accepted_vectors.append(vector)
            done = min(requested, len(outcome.questions))
            await ctx.progress(start + (end - start) * done // max(1, requested))
    return outcome
