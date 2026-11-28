import random

from app.generation.kinds.quiz_draft import QuizDraftParams, plan_slots
from app.generation.questions import GenQuestion, SourceChunk, duplicates, norm, split_counts, to_contract, validate
from app.practice.grading import correct_answer_text, grade_session, is_correct
from app.practice.service import pick

REFS = {"S1", "S2"}
ALL = ["SINGLE_CHOICE", "MULTIPLE_CHOICE", "TRUE_FALSE", "SHORT_ANSWER", "FILL_BLANK"]


def q(**overrides) -> GenQuestion:
    values = dict(
        type="SINGLE_CHOICE", content="Dạng chuẩn nào loại bỏ phụ thuộc bắc cầu?", options=["1NF", "2NF", "3NF", "Không chuẩn"],
        correct=["3NF"], explanation="3NF yêu cầu không có phụ thuộc bắc cầu vào khóa.", source_ref="S1",
    )
    values.update(overrides)
    return GenQuestion(**values)


def test_valid_single_choice_passes():
    assert validate(q(), allowed_types=ALL, refs=REFS) is None


def test_choice_rules():
    assert validate(q(correct=["3NF", "2NF"]), allowed_types=ALL, refs=REFS) == "Câu một lựa chọn phải có đúng 1 đáp án đúng."
    assert validate(q(correct=["BCNF"]), allowed_types=ALL, refs=REFS) == "Đáp án đúng không nằm trong các lựa chọn."
    assert validate(q(options=["Khóa chính", "khoá chính.", "3NF", "1NF"]), allowed_types=ALL, refs=REFS) == "Các lựa chọn bị trùng nhau."
    assert "Tất cả các đáp án trên" in validate(q(options=["1NF", "2NF", "3NF", "Tất cả các đáp án trên"]), allowed_types=ALL, refs=REFS)
    assert validate(q(options=["1NF", "3NF"]), allowed_types=ALL, refs=REFS) == "Cần 3–6 lựa chọn."
    multiple = q(type="MULTIPLE_CHOICE", options=["A", "B", "C"], correct=["A", "B", "C"])
    assert validate(multiple, allowed_types=ALL, refs=REFS) == "Câu nhiều lựa chọn không được đúng tất cả các lựa chọn."


def test_other_types_and_common_rules():
    assert validate(q(type="TRUE_FALSE", options=[], correct=[], answer="sai"), allowed_types=ALL, refs=REFS) is None
    assert validate(q(type="TRUE_FALSE", options=[], correct=[], answer="có lẽ"), allowed_types=ALL, refs=REFS) == "Câu đúng/sai thiếu đáp án."
    assert validate(q(type="SHORT_ANSWER", accepted_answers=["x" * 90]), allowed_types=ALL, refs=REFS) == "Đáp án trả lời ngắn quá dài (tối đa 80 ký tự)."
    blank = q(type="FILL_BLANK", content="Khóa ____ xác định duy nhất ____ một dòng.", accepted_answers=["chính"])
    assert validate(blank, allowed_types=ALL, refs=REFS) == "Câu điền khuyết phải có đúng một chỗ trống “____”."
    assert validate(q(source_ref="S9"), allowed_types=ALL, refs=REFS) == "Không chỉ ra đoạn tài liệu làm căn cứ."
    assert validate(q(explanation=""), allowed_types=ALL, refs=REFS) == "Thiếu giải thích đáp án."
    assert validate(q(), allowed_types=["TRUE_FALSE"], refs=REFS).startswith("Loại SINGLE_CHOICE")


def test_contract_matches_lms_question_format():
    source = SourceChunk("S1", "nội dung", "slide.pdf", 3, "l1", "m1")
    single = to_contract(q(correct=["3nf"]), points=2, topic_id="t1", source=source)
    assert single["options"][2] == {"id": "C", "text": "3NF"} and single["answer_key"] == {"optionId": "C"}
    assert single["points"] == 2 and single["topic_id"] == "t1" and single["ai_source"]["page"] == 3
    multiple = to_contract(q(type="MULTIPLE_CHOICE", correct=["1NF", "2NF"]), points=1, topic_id=None, source=None)
    assert multiple["answer_key"] == {"optionIds": ["A", "B"]} and multiple["grading_config"]["mode"] == "PARTIAL_WITH_PENALTY"
    assert to_contract(q(type="TRUE_FALSE", answer="Đúng"), points=1, topic_id=None, source=None)["answer_key"] == {"value": "true"}
    cleaned = to_contract(q(explanation="Theo tài liệu [S1]: 3NF loại bỏ phụ thuộc bắc cầu [Nguồn: S2]."), points=1, topic_id=None, source=None)
    assert cleaned["explanation"] == "Theo tài liệu: 3NF loại bỏ phụ thuộc bắc cầu."
    blank = to_contract(q(type="FILL_BLANK", content="Khóa ______ là duy nhất.", accepted_answers=["chính", "chính"]), points=1, topic_id=None, source=None)
    assert blank["content"] == "Khóa ____ là duy nhất."
    assert blank["answer_key"] == {"blanks": [{"id": "blank-1", "acceptedAnswers": ["chính"]}]}


def test_helpers():
    assert norm("  Khoá CHÍNH. ") == "khoa chinh"
    assert split_counts(5, {"EASY": 3, "MEDIUM": 5, "HARD": 2}) == {"EASY": 2, "MEDIUM": 2, "HARD": 1}
    assert sum(split_counts(7, {"a": 1, "b": 1, "c": 1}).values()) == 7
    scores = duplicates([[1, 0], [0.99, 0.1], [0, 1]], [[0, 1]], 0.9)
    assert scores[0] < 0.1 and scores[1] > 0.99 and scores[2] == 1.0


def test_plan_slots_split_by_difficulty_and_bloom():
    slots = plan_slots(QuizDraftParams(count=4, types=["SINGLE_CHOICE"], difficulty={"EASY": 1, "MEDIUM": 3}, bloom_levels=["REMEMBER", "APPLY"]), "t", "Chủ đề")
    assert [(s.difficulty, s.bloom, s.count) for s in slots] == [("EASY", "REMEMBER", 1), ("MEDIUM", "REMEMBER", 2), ("MEDIUM", "APPLY", 1)]
    assert sum(s.count for s in plan_slots(QuizDraftParams(count=7), None, None)) == 7


def test_practice_grading():
    single = {"id": "1", "type": "SINGLE_CHOICE", "options": [{"id": "A", "text": "x"}, {"id": "B", "text": "y"}], "answer_key": {"optionId": "B"}}
    multiple = {"id": "2", "type": "MULTIPLE_CHOICE", "answer_key": {"optionIds": ["A", "C"]}}
    short = {"id": "3", "type": "SHORT_ANSWER", "answer_key": {"acceptedAnswers": ["Khóa chính"]}, "grading_config": {"caseSensitive": False}}
    blank = {"id": "4", "type": "FILL_BLANK", "answer_key": {"blanks": [{"id": "blank-1", "acceptedAnswers": ["3NF"]}]}}
    assert is_correct(single, {"optionId": "B"}) and not is_correct(single, {"optionId": "A"}) and not is_correct(single, None)
    assert is_correct(multiple, {"optionIds": ["C", "A"]}) and not is_correct(multiple, {"optionIds": ["A"]})
    assert is_correct(short, {"text": "  khóa   CHÍNH "}) and not is_correct(short, {"text": "khoa chinh"})  # mặc định phân biệt dấu
    assert is_correct(blank, {"blanks": {"blank-1": "3nf"}})
    assert correct_answer_text(single) == "B. y"
    graded, correct, score = grade_session([single, multiple], {"1": {"optionId": "B"}})
    assert (correct, score, graded["2"]["correct"]) == (1, 5.0, False)


def test_practice_prefers_unseen_questions():
    pool = [{"id": str(i)} for i in range(6)]
    chosen = pick(pool, 4, seen={"0", "1", "2"}, rng=random.Random(1))
    assert {"3", "4", "5"} <= {item["id"] for item in chosen} and len(chosen) == 4


def test_clean_removes_source_ids_with_or_without_brackets():
    from app.generation.questions import clean

    assert clean("Theo tài liệu S1, GET dùng để đọc.") == "Theo tài liệu, GET dùng để đọc."
    assert clean("Tài liệu S1 quy định 403 là không có quyền.") == "Tài liệu quy định 403 là không có quyền."
    assert clean("Mã 201 (S1) là đã tạo [S2].") == "Mã 201 là đã tạo."
    assert clean("Theo đoạn S1 và S3, xem thêm.") == "Theo đoạn, xem thêm."
    assert clean("Ghế S1 không đổi") == "Ghế S1 không đổi"  # "S1" không đứng sau tài liệu/đoạn/nguồn thì giữ nguyên


def test_generated_question_accepts_scalar_answers_and_question_key():
    from app.generation.questions import GenBatch

    batch = GenBatch.model_validate({"questions": [
        {"type": "SINGLE_CHOICE", "content": "TCP là giao thức gì?", "options": ["A", "B"], "correct": "B"},
        {"type": "SINGLE_CHOICE", "content": "Cổng HTTPS?", "options": ["80", "443"], "correct": 1},
        {"type": "SHORT_ANSWER", "question": "DNS dùng cổng nào?", "accepted_answers": "53", "correct": None},
    ]})
    assert [q.correct for q in batch.questions] == [["B"], ["1"], []]
    assert batch.questions[2].content == "DNS dùng cổng nào?" and batch.questions[2].accepted_answers == ["53"]
