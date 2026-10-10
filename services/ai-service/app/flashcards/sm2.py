"""Thuật toán lặp lại ngắt quãng SM-2 (SuperMemo 2), tính ở server.

Nút Again / Hard / Good / Easy tương ứng q = 1 / 3 / 4 / 5.
- q < 3 (quên): repetitions = 0, interval = 1 ngày, lapses + 1.
- q >= 3 (nhớ): interval lần lượt 1 ngày, 6 ngày, rồi round(interval_cũ × EF); repetitions + 1.
- EF' = max(1.3, EF + 0.1 − (5 − q)·(0.08 + (5 − q)·0.02)), cập nhật sau khi tính interval (như SM-2 gốc).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta

GRADES = {"AGAIN": 1, "HARD": 3, "GOOD": 4, "EASY": 5}
MIN_EASE = 1.3
DEFAULT_EASE = 2.5


@dataclass(frozen=True)
class CardState:
    repetitions: int = 0
    interval: int = 1
    ease: float = DEFAULT_EASE
    lapses: int = 0


def next_ease(ease: float, q: int) -> float:
    return round(max(MIN_EASE, ease + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)), 4)


def review(state: CardState, q: int) -> CardState:
    if not 0 <= q <= 5:
        raise ValueError("q phải trong khoảng 0–5")
    if q < 3:
        return CardState(0, 1, next_ease(state.ease, q), state.lapses + 1)
    if state.repetitions == 0:
        interval = 1
    elif state.repetitions == 1:
        interval = 6
    else:
        interval = max(1, round(state.interval * state.ease))
    return CardState(state.repetitions + 1, interval, next_ease(state.ease, q), state.lapses)


def next_review_at(reviewed_at: datetime, interval_days: int) -> datetime:
    return reviewed_at + timedelta(days=interval_days)


def preview(state: CardState) -> dict[str, int]:
    """Số ngày tới lần ôn sau cho từng nút (hiển thị trên nút như Anki)."""
    return {grade: review(state, q).interval for grade, q in GRADES.items()}
