import asyncio
from datetime import datetime, timedelta, timezone

import pytest

from app.adaptive.mastery import Evidence, aggregate, decay, practice_evidence, smoothed, unit_key_for
from app.consumers import adaptive_consumer
from app.routes.adaptive import rank_topics

NOW = datetime(2026, 10, 10, 12, 0, tzinfo=timezone.utc)


def ev(key: str, ratio: float, days_ago: float = 0, weight: float = 1.0) -> Evidence:
    return Evidence(key, key.split(":")[1] if key.startswith("topic:") else None, None, ratio, NOW - timedelta(days=days_ago), weight)


def test_unit_falls_back_to_lesson_when_question_has_no_topic():
    assert unit_key_for("t1", "l1") == "topic:t1"
    assert unit_key_for(None, "l1") == "lesson:l1"
    assert unit_key_for(None, None) is None


def test_bayes_smoothing_keeps_one_answer_away_from_extremes():
    assert smoothed(0, 0) == 0.5
    assert smoothed(1, 1) == pytest.approx(2 / 3)
    assert smoothed(0, 1) == pytest.approx(1 / 3)
    assert smoothed(9, 10) == pytest.approx(10 / 12)


def test_half_life_is_fourteen_days():
    assert decay(0) == 1
    assert decay(14) == pytest.approx(0.5)
    assert decay(28) == pytest.approx(0.25)
    assert decay(-3) == 1  # đồng hồ lệch: không tăng trọng số


def test_recent_answers_weigh_more_than_old_ones():
    old_wrong_recent_right = aggregate([ev("topic:a", 0, 28), ev("topic:a", 0, 28), ev("topic:a", 1, 0)], NOW)["topic:a"]
    old_right_recent_wrong = aggregate([ev("topic:b", 1, 28), ev("topic:b", 1, 28), ev("topic:b", 0, 0)], NOW)["topic:b"]
    assert old_wrong_recent_right.mastery > 0.5 > old_right_recent_wrong.mastery
    assert old_wrong_recent_right.evidence_count == 3
    assert old_wrong_recent_right.last_evidence_at == NOW


def test_partial_credit_and_practice_weight():
    units = aggregate([ev("topic:a", 0.5), ev("topic:p", 1.0, weight=0.5)], NOW)
    assert units["topic:a"].correct_weight == pytest.approx(0.5)
    assert units["topic:p"].total_weight == pytest.approx(0.5)
    assert units["topic:p"].mastery == pytest.approx(1.5 / 2.5)


def test_practice_evidence_uses_answered_questions_only():
    questions = [{"id": "q1", "topic_id": "t1"}, {"id": "q2", "lesson_id": "l2"}, {"id": "q3", "topic_id": "t1"}]
    evidence = practice_evidence(questions, {"q1": {"correct": True}, "q2": {"correct": False}}, NOW)
    assert [(e.unit_key, e.ratio, e.weight) for e in evidence] == [("topic:t1", 1.0, 0.5), ("lesson:l2", 0.0, 0.5)]


def test_suggested_topics_are_close_to_the_best_match():
    ranked = rank_topics([({"id": "a", "name": "Chuẩn hóa"}, 0.86), ({"id": "b", "name": "SQL"}, 0.79), ({"id": "c", "name": "Giao dịch"}, 0.85)])
    assert [t["id"] for t in ranked] == ["a", "c", "b"]
    assert [t["suggested"] for t in ranked] == [True, True, False]
    assert rank_topics([({"id": "x", "name": "?"}, 0.70)])[0]["suggested"] is False


async def test_debouncer_runs_once_per_student_course_and_keeps_mastery_flag(monkeypatch):
    calls = []

    async def fake_refresh(user_id, course_id, *, recompute_mastery):
        calls.append((user_id, course_id, recompute_mastery))

    monkeypatch.setattr(adaptive_consumer.service, "refresh", fake_refresh)
    debouncer = adaptive_consumer.Debouncer(0.05)
    debouncer.schedule("u1", "c1", False)
    debouncer.schedule("u1", "c1", True)
    debouncer.schedule("u2", "c1", False)
    await asyncio.sleep(0.15)
    assert sorted(calls) == [("u1", "c1", True), ("u2", "c1", False)]


def test_only_student_events_with_course_are_handled(monkeypatch):
    seen = []
    monkeypatch.setattr(adaptive_consumer, "debouncer", lambda: type("D", (), {"schedule": lambda self, *a, **k: seen.append((a, k))})())
    adaptive_consumer.handle({"actor_role": "INSTRUCTOR", "course_id": "c", "user_id": "u", "event_type": "QUIZ_GRADED"})
    adaptive_consumer.handle({"actor_role": "STUDENT", "course_id": None, "user_id": "u", "event_type": "QUIZ_GRADED"})
    adaptive_consumer.handle({"actor_role": "STUDENT", "course_id": "c", "user_id": "u", "event_type": "QUIZ_GRADED"})
    assert seen == [(("u", "c"), {"recompute_mastery": True})]
