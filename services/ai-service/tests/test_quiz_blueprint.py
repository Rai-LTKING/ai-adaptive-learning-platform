from app.generation.kinds.quiz_blueprint import build_rows


def test_blueprint_rows_group_and_split_points():
    items = [
        {"topic": "T1", "outcome": "O1", "bloom": "REMEMBER", "difficulty": "EASY", "type": "SINGLE_CHOICE", "points": 1},
        {"topic": "T1", "outcome": "O2", "bloom": "REMEMBER", "difficulty": "EASY", "type": "TRUE_FALSE", "points": 1},
        {"topic": "T1", "outcome": "O1", "bloom": "REMEMBER", "difficulty": "EASY", "type": "SINGLE_CHOICE", "points": 2},
        {"topic": "T2", "outcome": None, "bloom": "APPLY", "difficulty": "HARD", "type": "ESSAY", "points": 4},
        {"topic": None, "outcome": None, "bloom": "UNDERSTAND", "difficulty": "MEDIUM", "type": "SINGLE_CHOICE", "points": 1},
    ]
    rows = build_rows(items, ["topic", "bloom", "difficulty"])
    assert [(r["topic"], r["bloom_level"], r["points_per_question"], r["target_count"]) for r in rows] == [
        ("T1", "REMEMBER", 1.0, 2), ("T1", "REMEMBER", 2.0, 1), ("T2", "APPLY", 4.0, 1), (None, "UNDERSTAND", 1.0, 1),
    ]
    assert all(r["outcome"] is None and r["question_type"] is None for r in rows)
    assert sum(r["target_count"] for r in build_rows(items, ["type"])) == 5
