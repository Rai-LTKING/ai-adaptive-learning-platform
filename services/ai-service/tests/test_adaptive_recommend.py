from datetime import datetime, timedelta, timezone

import pytest

from app.adaptive.recommend import (
    CourseState,
    Lesson,
    build_candidates,
    duration_text,
    rank_score,
    reasoning,
    resolve_status,
    urgency,
)

NOW = datetime(2026, 10, 20, 8, 0, tzinfo=timezone.utc)
LESSONS = [Lesson("l1", "Mô hình quan hệ", 1), Lesson("l2", "Truy vấn SQL", 2), Lesson("l3", "Chuẩn hóa", 3), Lesson("l4", "Giao dịch", 4)]


def unit(key: str, name: str, mastery: float, *, lessons=None, evidence=3, correct=None, total=3.0) -> dict:
    topic = key.split(":")[1] if key.startswith("topic:") else None
    return {
        "unit_key": key, "topic_id": topic, "lesson_id": None if topic else key.split(":")[1], "name": name, "mastery": mastery,
        "evidence_count": evidence, "correct_weight": total * mastery if correct is None else correct, "total_weight": total,
        "lessons": lessons or [],
    }


def state(**overrides) -> CourseState:
    values = dict(
        user_id="u", course_id="c", now=NOW, lessons=LESSONS, completed_lessons={"l1", "l2", "l3"},
        lesson_units={"l1": ["topic:t1", "lesson:l1"], "l2": ["topic:t2", "lesson:l2"], "l3": ["topic:t3", "lesson:l3"], "l4": ["lesson:l4"]},
        units={}, deadlines=[],
    )
    values.update(overrides)
    return CourseState(**values)


def test_score_weights_and_renormalization_without_peer_data():
    assert rank_score({"urgency": 1, "need": 1, "sequence": 1, "peer_success": 1}) == 1
    assert rank_score({"urgency": 0, "need": 0.5, "sequence": 1, "peer_success": 0}) == pytest.approx(0.35)
    assert rank_score({"urgency": 0, "need": 0.5, "sequence": 1, "peer_success": None}) == pytest.approx(0.35 / 0.85, abs=1e-4)


def test_urgency_grows_linearly_inside_72_hours():
    assert urgency(72) == 0
    assert urgency(36) == pytest.approx(0.5)
    assert urgency(0) == 1
    assert urgency(100) == 0


def test_duration_text():
    assert duration_text(0.4) == "chưa đầy 1 giờ"
    assert duration_text(19.6) == "20 giờ"
    assert duration_text(60) == "2 ngày"


def test_without_evidence_next_lesson_is_recommended():
    candidates = build_candidates(state())
    assert [(c.reason_code, c.item_id) for c in candidates] == [("NEXT", "l4")]
    assert candidates[0].factors["need"] == 0.5  # prior Bayes khi chưa có bằng chứng
    assert reasoning("NEXT", candidates[0].payload, NOW) == "Bài tiếp theo: “Giao dịch”."


def test_very_weak_topic_outranks_next_lesson_but_mild_weakness_does_not():
    weak = state(units={
        "topic:t3": unit("topic:t3", "Chuẩn hóa", 0.2, lessons=[{"id": "l3", "title": "Chuẩn hóa", "order_index": 3}], correct=0.4, total=1.0),
        "topic:t2": unit("topic:t2", "Truy vấn SQL", 0.55, lessons=[{"id": "l2", "title": "Truy vấn SQL", "order_index": 2}]),
        "topic:t4": unit("topic:t4", "Giao dịch", 0.54, lessons=[{"id": "l4", "title": "Giao dịch", "order_index": 4}], correct=2, total=3),
        "topic:t1": unit("topic:t1", "Mô hình", 0.9, lessons=[{"id": "l1", "title": "Mô hình quan hệ", "order_index": 1}]),
    })
    order = [(c.reason_code, c.item_id) for c in build_candidates(weak)]
    assert order == [("REMEDIATE", "l3"), ("NEXT", "l4"), ("PRACTICE", "t3"), ("REMEDIATE", "l2"), ("PRACTICE", "t2")]


def test_remediation_reason_names_topic_lesson_and_material_page():
    weak = state(units={"topic:t3": unit("topic:t3", "Chuẩn hóa", 0.3, lessons=[{"id": "l3", "title": "Chuẩn hóa", "order_index": 3}], correct=1.2, total=3.0)})
    weak.materials["topic:t3"] = {"id": "m1", "title": "chuong3.pdf", "page": 12, "file_url": "/f.pdf", "lesson_id": "l3"}
    remediate = next(c for c in build_candidates(weak) if c.reason_code == "REMEDIATE")
    assert remediate.payload["correct_pct"] == 40
    assert reasoning("REMEDIATE", remediate.payload, NOW) == "Bạn đúng 40% câu chủ đề “Chuẩn hóa”, nên xem lại bài “Chuẩn hóa” và tài liệu “chuong3.pdf” (trang 12)."


def test_unlinked_topic_falls_back_to_material_and_single_answer_is_not_enough():
    weak = state(units={
        "topic:t9": unit("topic:t9", "Index", 0.25),
        "topic:t8": unit("topic:t8", "Trigger", 0.33, evidence=1),
    })
    weak.materials["topic:t9"] = {"id": "m9", "title": "index.pdf", "page": None, "file_url": "/i.pdf", "lesson_id": None}
    remediate = [c for c in build_candidates(weak) if c.reason_code == "REMEDIATE"]
    assert [(c.item_type, c.item_id) for c in remediate] == [("MATERIAL", "m9")]
    assert reasoning("REMEDIATE", remediate[0].payload, NOW) == "Bạn đúng 25% câu chủ đề “Index”, nên đọc tài liệu “index.pdf”."


def test_next_lesson_is_dropped_when_it_is_already_a_remediation_target():
    weak = state(completed_lessons={"l1", "l2"}, units={"lesson:l3": unit("lesson:l3", "Chuẩn hóa", 0.2, lessons=[{"id": "l3", "title": "Chuẩn hóa", "order_index": 3}])})
    candidates = build_candidates(weak)
    assert [(c.reason_code, c.item_id) for c in candidates] == [("REMEDIATE", "l3"), ("PRACTICE", "l3")]
    assert reasoning("REMEDIATE", candidates[0].payload, NOW) == "Bạn đúng 20% câu của bài “Chuẩn hóa”, nên học bài này."


def test_deadlines_inside_window_rank_by_urgency():
    s = state(deadlines=[
        {"kind": "ASSIGNMENT", "id": "a1", "title": "Bài tập 2", "due_at": NOW + timedelta(hours=20), "lesson_id": None},
        {"kind": "QUIZ", "id": "q1", "title": "Quiz 3", "due_at": NOW + timedelta(hours=6), "lesson_id": "l3"},
        {"kind": "QUIZ", "id": "q2", "title": "Quiz xa", "due_at": NOW + timedelta(days=5), "lesson_id": None},
    ])
    candidates = build_candidates(s)
    assert [c.item_id for c in candidates if c.reason_code == "DEADLINE"] == ["q1", "a1"]
    assignment = next(c for c in candidates if c.item_id == "a1")
    assert reasoning("DEADLINE", assignment.payload, NOW) == "Bài tập “Bài tập 2” hết hạn sau 20 giờ, bạn chưa nộp."
    assert reasoning("DEADLINE", assignment.payload, NOW + timedelta(hours=19, minutes=30)) == "Bài tập “Bài tập 2” hết hạn sau chưa đầy 1 giờ, bạn chưa nộp."
    assert assignment.expires_at == NOW + timedelta(hours=20)


def test_resolution_marks_done_only_when_the_work_was_done():
    s = state(submitted_assignments={"a1"}, finished_quizzes={"q1"}, units={"topic:t3": unit("topic:t3", "Chuẩn hóa", 0.7)})
    assert resolve_status({"reason_code": "DEADLINE", "item_type": "ASSIGNMENT", "item_id": "a1", "payload": {}}, s) == "DONE"
    assert resolve_status({"reason_code": "DEADLINE", "item_type": "QUIZ", "item_id": "q1", "payload": {}}, s) == "DONE"
    assert resolve_status({"reason_code": "DEADLINE", "item_type": "QUIZ", "item_id": "q9", "payload": {}}, s) == "EXPIRED"
    assert resolve_status({"reason_code": "NEXT", "item_type": "LESSON", "item_id": "l3", "payload": {}}, s) == "DONE"
    assert resolve_status({"reason_code": "REMEDIATE", "item_type": "LESSON", "item_id": "l3", "payload": {"unit_key": "topic:t3"}}, s) == "DONE"
    two_of_three = state(units={"topic:t3": unit("topic:t3", "Chuẩn hóa", 0.54, correct=2, total=3)})
    assert resolve_status({"reason_code": "REMEDIATE", "item_type": "LESSON", "item_id": "l3", "payload": {"unit_key": "topic:t3"}}, two_of_three) == "DONE"
    assert resolve_status({"reason_code": "REMEDIATE", "item_type": "LESSON", "item_id": "l2", "payload": {"unit_key": "topic:t2"}}, s) == "EXPIRED"


def test_practice_follows_weak_topics_with_cooldown_and_needs_questions():
    weak_unit = unit("topic:t3", "Chuẩn hóa", 0.3, lessons=[{"id": "l3", "title": "Chuẩn hóa", "order_index": 3}])
    practice = next(c for c in build_candidates(state(units={"topic:t3": weak_unit})) if c.reason_code == "PRACTICE")
    assert reasoning("PRACTICE", practice.payload, NOW) == "Luyện 5 câu chủ đề “Chuẩn hóa” để củng cố (mức thành thạo hiện tại 30%)."
    recent = state(units={"topic:t3": weak_unit}, practiced_at={"topic:t3": NOW - timedelta(hours=3)})
    assert not [c for c in build_candidates(recent) if c.reason_code == "PRACTICE"]
    no_source = state(units={"topic:t3": weak_unit}, ai_enabled=False)
    assert not [c for c in build_candidates(no_source) if c.reason_code == "PRACTICE"]
    bank_only = state(units={"topic:t3": weak_unit}, ai_enabled=False, bank_topics={"t3": 8})
    assert [c.item_id for c in build_candidates(bank_only) if c.reason_code == "PRACTICE"] == ["t3"]


def test_practice_is_done_after_a_session_completed_since_the_suggestion():
    weak = state(units={"topic:t3": unit("topic:t3", "Chuẩn hóa", 0.3)}, practiced_at={"topic:t3": NOW})
    row = {"reason_code": "PRACTICE", "item_type": "PRACTICE", "item_id": "t3", "payload": {"unit_key": "topic:t3"}}
    assert resolve_status({**row, "created_at": NOW - timedelta(hours=2)}, weak) == "DONE"
    assert resolve_status({**row, "created_at": NOW + timedelta(hours=1)}, weak) == "EXPIRED"
