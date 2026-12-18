from app.generation.kinds.quiz_draft import QuizDraftParams, plan_slots
from app.generation.questions import GENERATABLE_TYPES, GenQuestion, _prompt, Slot, SourceChunk, to_contract, validate

REFS = {"S1"}


def q(type_: str, **overrides) -> GenQuestion:
    values = dict(type=type_, content="Câu hỏi kiểm tra nội dung bài học?", explanation="Giải thích dựa trên tài liệu bài học.", source_ref="S1")
    values.update(overrides)
    return GenQuestion(**values)


def ok(question: GenQuestion) -> bool:
    return validate(question, allowed_types=list(GENERATABLE_TYPES), refs=REFS) is None


def test_yes_no_and_numeric():
    assert ok(q("YES_NO", answer="có"))
    assert to_contract(q("YES_NO", answer="Không"), points=1, topic_id=None, source=None)["answer_key"] == {"value": "no"}
    assert not ok(q("NUMERIC"))
    numeric = to_contract(q("NUMERIC", value=3.5, tolerance=0.1, unit="ms"), points=1, topic_id=None, source=None)
    assert numeric["answer_key"] == {"value": 3.5, "unit": "ms"}
    assert numeric["grading_config"] == {"absoluteTolerance": 0.1, "relativeTolerance": 0}


def test_multi_blank_fill_and_dropdown():
    fill = q("FILL_BLANK", content="SELECT lop, COUNT(*) FROM sv ____ lop ____ COUNT(*) > 30;",
             blanks=[{"accepted_answers": ["GROUP BY"]}, {"accepted_answers": ["HAVING"]}])
    assert ok(fill)
    contract = to_contract(fill, points=2, topic_id=None, source=None)
    assert contract["content"] == "SELECT lop, COUNT(*) FROM sv ___(1)___ lop ___(2)___ COUNT(*) > 30;"
    assert [b["id"] for b in contract["interaction_config"]["blanks"]] == ["blank-1", "blank-2"]
    assert contract["answer_key"]["blanks"][1] == {"id": "blank-2", "acceptedAnswers": ["HAVING"]}
    assert not ok(fill.model_copy(update={"blanks": fill.blanks[:1]}))

    drop = q("DROPDOWN", content="Mức cô lập chặn phantom read là ____.", blanks=[{"options": ["READ COMMITTED", "SERIALIZABLE"], "correct": "serializable"}])
    assert ok(drop)
    dropdown = to_contract(drop, points=1, topic_id=None, source=None)
    assert dropdown["answer_key"] == {"selections": {"blank-1": "B"}}
    assert not ok(q("DROPDOWN", content="X là ____.", blanks=[{"options": ["A", "B"], "correct": "C"}]))


def test_matching_ordering_drag_drop():
    pairs = [{"left": "TCP", "right": "Tầng giao vận"}, {"left": "IP", "right": "Tầng mạng"}, {"left": "HTTP", "right": "Tầng ứng dụng"}]
    matching = q("MATCHING", pairs=pairs, distractors=["Tầng vật lý"])
    assert ok(matching)
    contract = to_contract(matching, points=1, topic_id=None, source=None)
    assert len(contract["interaction_config"]["rightItems"]) == 4 and contract["answer_key"]["pairs"][0] == {"leftId": "l1", "rightId": "r1"}
    assert not ok(q("MATCHING", pairs=pairs[:2]))

    ordering = to_contract(q("ORDERING", items=["A bước một", "B bước hai", "C bước ba"]), points=1, topic_id=None, source=None)
    assert ordering["answer_key"] == {"order": ["s1", "s2", "s3"]}
    assert [i["id"] for i in ordering["interaction_config"]["items"]] != ["s1", "s2", "s3"]  # không lộ thứ tự đúng

    drag = q("DRAG_DROP", groups=[{"zone": "Số nguyên", "items": ["int", "long"]}, {"zone": "Số thực", "items": ["float"]}])
    assert ok(drag)
    placements = to_contract(drag, points=1, topic_id=None, source=None)["answer_key"]["placements"]
    assert {"itemId": "d3", "zoneId": "z2"} in placements
    assert not ok(q("DRAG_DROP", groups=[{"zone": "A", "items": ["x", "y", "z"]}]))


def test_manual_and_code_types():
    assert not ok(q("ESSAY", rubric=["Đúng ý chính"]))
    essay = to_contract(q("ESSAY", rubric=["Nêu đúng khái niệm", "Có ví dụ"]), points=4, topic_id=None, source=None)
    assert essay["grading_config"] == {"mode": "MANUAL", "rubric": ["Nêu đúng khái niệm", "Có ví dụ"]} and essay["answer_key"] == {}
    upload = to_contract(q("FILE_UPLOAD", rubric=["a", "b"]), points=1, topic_id=None, source=None)
    assert upload["interaction_config"]["allowedExtensions"] and upload["grading_config"]["mode"] == "MANUAL"

    code = q("CODE", language="python", content="Đọc hai số nguyên a b trên một dòng từ stdin, in ra tổng a + b.",
             test_cases=[{"stdin": "1 2", "expected_output": "3"}, {"stdin": "5 5", "expected_output": "10"}])
    assert ok(code)
    contract = to_contract(code, points=2, topic_id=None, source=None)
    assert contract["interaction_config"]["languages"] == ["python"]
    assert [case["hidden"] for case in contract["grading_config"]["testCases"]] == [False, True]
    assert not ok(code.model_copy(update={"language": "cobol"}))
    assert not ok(code.model_copy(update={"test_cases": code.test_cases[:1]}))


def code_question(content: str, cases: list[tuple[str, str]], **overrides) -> GenQuestion:
    return q("CODE", language=overrides.pop("language", "python"), content=content,
             test_cases=[{"stdin": stdin, "expected_output": out} for stdin, out in cases], **overrides)


def test_code_questions_the_grader_cannot_run_are_rejected():
    # Chỉ định nghĩa hàm, không đọc stdin / in kết quả: stdout rỗng, không bao giờ khớp.
    assert not ok(code_question("Viết hàm xep_loai(diem, nguong_dat=5.0) trả về 'Đạt' nếu điểm >= ngưỡng, ngược lại 'Chưa đạt'.",
                                [("7", "Đạt"), ("3", "Chưa đạt")]))
    # Thư viện ngoài: image chấm chỉ có thư viện chuẩn.
    assert not ok(code_question("Cho một mảng NumPy điểm số đọc từ dòng đầu của stdin, in ra mean và max.",
                                [("1 2 3", "2.00\n3"), ("4 6", "5.00\n6")]))
    # Đọc tệp: sandbox chỉ có tệp mã nguồn.
    assert not ok(code_question("Đọc bảng điểm từ file diem.csv, in ra số hàng có cột diem >= 5.0.", [("", "3"), ("", "4")]))
    assert not ok(code_question("Đọc từ stdin rồi in ra kết quả.", [("1", "1"), ("2", "2")], starter_code="with open('a.txt') as f:\n    pass"))
    # Số thực không chốt định dạng: 0.81 và 0.729 lệch số chữ số, bộ chấm so chuỗi nên lời giải in 0.8100 bị chấm sai.
    unformatted = code_question("Đọc số nguyên N từ stdin, in ra xác suất 0.9^N để N dịch vụ đều thành công.", [("2", "0.81"), ("3", "0.729")])
    assert not ok(unformatted)
    assert not ok(code_question("Đọc số nguyên N từ stdin, in ra xác suất 0.9^N.", [("2", "0.8100"), ("3", "0.7290")]))
    assert ok(code_question("Đọc số nguyên N từ stdin, in ra xác suất 0.9^N làm tròn đúng 4 chữ số thập phân.",
                            [("2", "0.8100"), ("3", "0.7290")]))
    # Java phải có lớp Main (bộ chấm chạy `java Main`).
    java = "Đọc hai số nguyên từ stdin, in ra tổng."
    assert not ok(code_question(java, [("1 2", "3"), ("2 2", "4")], language="java", starter_code="public class Solution {}"))
    assert ok(code_question(java, [("1 2", "3"), ("2 2", "4")], language="java", starter_code="public class Main {\n}"))
    # Không nhầm địa chỉ IP / phiên bản với số thực.
    assert ok(code_question("Đọc một địa chỉ IPv4 từ stdin, in ra địa chỉ mạng /24.", [("192.168.1.7", "192.168.1.0"), ("10.0.0.9", "10.0.0.0")]))


def test_code_prompt_states_grader_limits():
    prompt = _prompt([Slot(1, ["CODE"])], [SourceChunk("S1", "nội dung", "Bài 1")], [], "Viết tiếng Việt.")
    assert "thư viện chuẩn" in prompt and "numpy" in prompt and "chữ số thập phân" in prompt and "Main" in prompt


def test_prompt_only_mentions_requested_types_and_teacher_note():
    from app.generation.questions import GenerationStyle

    prompt = _prompt([Slot(2, ["MATCHING"]), Slot(1, ["CODE"])], [SourceChunk("S1", "nội dung", "Bài 1")], [], "Viết tiếng Việt.",
                     GenerationStyle(code_language="java", instructions="Ưu tiên ví dụ thực tế"))
    assert "MATCHING:" in prompt and "CODE:" in prompt and "SINGLE_CHOICE:" not in prompt
    assert '"java"' in prompt and "Ưu tiên ví dụ thực tế" in prompt


def test_plan_slots_split_types_evenly():
    slots = plan_slots(QuizDraftParams(count=6, types=["SINGLE_CHOICE", "MATCHING", "ESSAY"]), None, None)
    by_type: dict[str, int] = {}
    for slot in slots:
        assert len(slot.types) == 1
        by_type[slot.types[0]] = by_type.get(slot.types[0], 0) + slot.count
    assert by_type == {"SINGLE_CHOICE": 2, "MATCHING": 2, "ESSAY": 2}
    assert sum(s.count for s in slots) == 6


def test_plan_slots_follow_teacher_type_counts():
    params = QuizDraftParams(count=1, types=["SINGLE_CHOICE"], type_counts={"SINGLE_CHOICE": 5, "CODE": 2, "ESSAY": 0})
    assert params.count == 7 and params.types == ["SINGLE_CHOICE", "CODE"]
    slots = plan_slots(params, None, None)
    by_type: dict[str, int] = {}
    for slot in slots:
        by_type[slot.types[0]] = by_type.get(slot.types[0], 0) + slot.count
    assert by_type == {"SINGLE_CHOICE": 5, "CODE": 2}
    assert {slot.difficulty for slot in slots if slot.types == ["CODE"]} != {"EASY"}  # loại ít câu vẫn rải qua các mức


def test_type_counts_must_have_questions():
    import pytest
    from pydantic import ValidationError

    with pytest.raises(ValidationError):
        QuizDraftParams(type_counts={"ESSAY": 0})
    with pytest.raises(ValidationError):
        QuizDraftParams(type_counts={"SINGLE_CHOICE": 20, "ESSAY": 11})
