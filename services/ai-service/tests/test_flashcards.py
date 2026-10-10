from datetime import datetime, timedelta, timezone

import pytest

from app.adaptive.recommend import build_candidates, reasoning, resolve_status
from app.flashcards import sm2
from app.flashcards.service import seconds_until, vn_day_bounds
from app.generation.kinds.flashcard_set import Card, card_key, finalize

from test_adaptive_recommend import NOW, state


def run(grades: list[str]) -> sm2.CardState:
    card = sm2.CardState()
    for grade in grades:
        card = sm2.review(card, sm2.GRADES[grade])
    return card


def test_good_answers_follow_1_6_then_interval_times_ease():
    assert run(["GOOD"]) == sm2.CardState(1, 1, 2.5, 0)
    assert run(["GOOD", "GOOD"]).interval == 6
    assert run(["GOOD", "GOOD", "GOOD"]).interval == 15  # round(6 × 2.5)
    assert run(["GOOD", "GOOD", "GOOD", "GOOD"]).interval == 38  # round(15 × 2.5)


def test_ease_changes_by_grade_and_has_a_floor():
    assert run(["EASY"]).ease == pytest.approx(2.6)
    assert run(["HARD"]).ease == pytest.approx(2.36)
    assert run(["AGAIN"]).ease == pytest.approx(1.96)
    assert run(["AGAIN"] * 5).ease == sm2.MIN_EASE
    # EF mới chỉ áp dụng cho lần sau: Easy ở lần 3 vẫn nhân với EF cũ
    assert run(["GOOD", "GOOD", "EASY"]).interval == 15


def test_forgetting_resets_repetitions_and_counts_lapses():
    card = run(["GOOD", "GOOD", "GOOD", "AGAIN"])
    assert (card.repetitions, card.interval, card.lapses) == (0, 1, 1)
    assert run(["GOOD", "GOOD", "GOOD", "AGAIN", "GOOD", "GOOD"]).interval == 6
    with pytest.raises(ValueError):
        sm2.review(sm2.CardState(), 7)


def test_preview_and_next_review_date():
    assert sm2.preview(run(["GOOD", "GOOD"])) == {"AGAIN": 1, "HARD": 15, "GOOD": 15, "EASY": 15}
    at = datetime(2026, 10, 20, 12, tzinfo=timezone.utc)
    assert sm2.next_review_at(at, 6) == at + timedelta(days=6)


def test_reminder_clock_uses_vietnam_time():
    assert seconds_until(19, datetime(2026, 10, 20, 11, 0, tzinfo=timezone.utc)) == 3600  # 18:00 VN
    assert seconds_until(19, datetime(2026, 10, 20, 12, 30, tzinfo=timezone.utc)) == 23.5 * 3600  # 19:30 VN -> mai
    start, end = vn_day_bounds(datetime(2026, 10, 20, 18, 0, tzinfo=timezone.utc))  # 01:00 ngày 21 giờ VN
    assert (start, end) == (datetime(2026, 10, 20, 17, 0), datetime(2026, 10, 21, 17, 0))


def test_card_keys_dedupe_by_front_text():
    cards = finalize([Card(front="Khóa chính là gì?", back="a"), Card(front="khoá chính là gì", back="b"), Card(front="3NF? [S2]", back="c [S1]")])
    assert [card["back"] for card in cards] == ["a", "c"]
    assert cards[0]["key"] == card_key("KHÓA CHÍNH LÀ GÌ?") and len(cards[0]["key"]) == 16


def test_due_flashcards_become_a_recommendation_until_reviewed():
    s = state(due_cards=12)
    card = next(c for c in build_candidates(s) if c.reason_code == "REVIEW_FLASHCARDS")
    assert reasoning("REVIEW_FLASHCARDS", card.payload, NOW) == "12 thẻ ghi nhớ đến hạn ôn hôm nay."
    assert card.factors["urgency"] == pytest.approx(0.6)
    row = {"reason_code": "REVIEW_FLASHCARDS", "item_type": "FLASHCARDS", "item_id": "c", "payload": {}}
    assert resolve_status(row, state(due_cards=0)) == "DONE"
    assert not [c for c in build_candidates(state()) if c.reason_code == "REVIEW_FLASHCARDS"]


def test_admin_limits_merge_with_env_defaults():
    from app.system_settings import defaults, merge

    base = defaults()
    assert merge(None) == base
    assert merge('{"tutor_daily_limit": 10}') == {**base, "tutor_daily_limit": 10}
    assert merge({"tutor_daily_limit": -5, "generate_daily_limit": "x"}) == base
