"""QUIZ_BLUEPRINT: AI đọc lại các câu đang có trong quiz và đề xuất ma trận đề.

Mỗi câu được gắn chủ đề, CLO, mức Bloom và độ khó (giữ nhãn giảng viên đã gắn, trừ khi chọn phân loại lại; chủ đề /
CLO ưu tiên danh mục sẵn có của khóa, chỉ đề xuất mới khi không có cái nào phù hợp). Sau đó các câu được gom thành
dòng ma trận theo các chiều giảng viên chọn (luôn tách theo điểm/câu). Kết quả chỉ là đề xuất: lms-api
(`POST /api/quizzes/:id/ai-blueprint`) tạo chủ đề / CLO mới và lưu ma trận khi giảng viên bấm áp dụng.
"""

from __future__ import annotations

import hashlib
import json
from typing import Any, Literal

from pydantic import BaseModel, Field
from sqlalchemy import text

from ...db import connect
from ..jobs import GenerationRequest, JobContext
from ..prompts import SYSTEM_PROMPT
from ..questions import BLOOM_LEVELS, DIFFICULTIES
from ..registry import GeneratorSpec, register
from ..structured import GenerationError, generate_json

Dimension = Literal["topic", "outcome", "bloom", "difficulty", "type"]
BATCH = 20
PREVIEW_CHARS = 700


class QuizBlueprintParams(BaseModel):
    group_by: list[Dimension] = Field(default_factory=lambda: ["topic", "bloom", "difficulty"], min_length=1)
    reclassify: bool = False  # True: AI phân loại lại cả nhãn giảng viên đã gắn


class Classified(BaseModel):
    number: int
    topic: str | None = Field(default=None, max_length=20)
    outcome: str | None = Field(default=None, max_length=20)
    bloom: Literal["REMEMBER", "UNDERSTAND", "APPLY", "ANALYZE", "EVALUATE", "CREATE"] | None = None
    difficulty: Literal["EASY", "MEDIUM", "HARD"] | None = None


class NewTopic(BaseModel):
    key: str = Field(max_length=20)
    name: str = Field(min_length=2, max_length=120)
    code: str | None = Field(default=None, max_length=20)


class NewOutcome(BaseModel):
    key: str = Field(max_length=20)
    code: str = Field(min_length=1, max_length=20)
    description: str = Field(min_length=5, max_length=400)


class ClassifyBatch(BaseModel):
    questions: list[Classified] = Field(default_factory=list, max_length=BATCH + 5)
    new_topics: list[NewTopic] = Field(default_factory=list, max_length=6)
    new_outcomes: list[NewOutcome] = Field(default_factory=list, max_length=4)


# ---------------------------------------------------------------- dữ liệu


async def load_quiz(quiz_id: str) -> dict[str, Any]:
    async with connect() as conn:
        quiz = (await conn.execute(
            text("SELECT z.id, z.title, COALESCE(z.course_id, l.course_id) AS course_id FROM quizzes z LEFT JOIN lessons l ON l.id = z.lesson_id WHERE z.id = :id"),
            {"id": quiz_id},
        )).mappings().first()
        if not quiz:
            raise GenerationError("Không tìm thấy quiz.")
        questions = (await conn.execute(
            text(
                """
                SELECT id, type::text AS type, content, explanation, points, topic_id, learning_outcome_id,
                       bloom_level::text AS bloom, difficulty::text AS difficulty
                FROM questions WHERE quiz_id = :q AND is_active ORDER BY order_index, id
                """
            ),
            {"q": quiz_id},
        )).mappings().all()
        topics = (await conn.execute(
            text("SELECT id, code, name FROM course_question_topics WHERE course_id = :c ORDER BY order_index, name"), {"c": quiz["course_id"]},
        )).mappings().all()
        outcomes = (await conn.execute(
            text("SELECT id, code, description FROM course_learning_outcomes WHERE course_id = :c ORDER BY code"), {"c": quiz["course_id"]},
        )).mappings().all()
    return {
        "title": quiz["title"],
        "questions": [dict(row) for row in questions],
        "topics": [{"key": f"T{i + 1}", "id": row["id"], "code": row["code"], "name": row["name"], "new": False} for i, row in enumerate(topics)],
        "outcomes": [{"key": f"O{i + 1}", "id": row["id"], "code": row["code"], "description": row["description"], "new": False}
                     for i, row in enumerate(outcomes)],
    }


def _missing(question: dict[str, Any], reclassify: bool) -> bool:
    return reclassify or not all(question.get(field) for field in ("topic_id", "learning_outcome_id", "bloom", "difficulty"))


# ---------------------------------------------------------------- gom thành dòng ma trận (thuần, có unit test)


def build_rows(items: list[dict[str, Any]], group_by: list[str]) -> list[dict[str, Any]]:
    """Gom câu thành dòng ma trận theo các chiều đã chọn; chiều không chọn để null (= “Tất cả”). Luôn tách theo điểm/câu
    vì mỗi dòng chỉ có một mức điểm."""
    order = {
        "bloom": {value: i for i, value in enumerate(BLOOM_LEVELS)},
        "difficulty": {value: i for i, value in enumerate(DIFFICULTIES)},
    }
    groups: dict[tuple, dict[str, Any]] = {}
    for item in items:
        row = {
            "topic": item.get("topic") if "topic" in group_by else None,
            "outcome": item.get("outcome") if "outcome" in group_by else None,
            "bloom_level": item.get("bloom") if "bloom" in group_by else None,
            "difficulty": item.get("difficulty") if "difficulty" in group_by else None,
            "question_type": item.get("type") if "type" in group_by else None,
            "points_per_question": float(item.get("points") or 1),
        }
        key = tuple(row.values())
        groups.setdefault(key, {**row, "target_count": 0})["target_count"] += 1

    def sort_key(row: dict[str, Any]) -> tuple:
        return (
            row["topic"] is None, row["topic"] or "", row["outcome"] or "",
            order["bloom"].get(row["bloom_level"], 99), order["difficulty"].get(row["difficulty"], 99),
            row["question_type"] or "", row["points_per_question"],
        )

    return sorted(groups.values(), key=sort_key)


# ---------------------------------------------------------------- gọi LLM


def _prompt(title: str, batch: list[dict[str, Any]], topics: list[dict[str, Any]], outcomes: list[dict[str, Any]]) -> str:
    topic_lines = "\n".join(f"- {t['key']}: {t['name']}{f' ({t['code']})' if t.get('code') else ''}" for t in topics) or "- (chưa có)"
    outcome_lines = "\n".join(f"- {o['key']}: {o['code']} – {o['description']}" for o in outcomes) or "- (chưa có)"
    question_lines = "\n\n".join(
        f"Câu {q['number']} [{q['type']}, {q['points']} điểm]\n{q['preview']}" for q in batch
    )
    return (
        f"Phân loại các câu hỏi của bài kiểm tra “{title}” để lập ma trận đề.\n"
        "Với MỖI câu, trả về:\n"
        "- `topic`: khóa của chủ đề phù hợp nhất trong danh sách CHỦ ĐỀ. Chỉ khi không chủ đề nào phù hợp mới đề xuất chủ đề mới "
        "trong `new_topics` với khóa N1, N2... (tên ngắn gọn, ở mức chương/mảng kiến thức, dùng lại cho nhiều câu; tối đa 6 chủ đề mới).\n"
        "- `outcome`: khóa CLO phù hợp trong danh sách CHUẨN ĐẦU RA, hoặc null nếu không có CLO nào phù hợp. Chỉ khi danh sách CLO trống "
        "mới được đề xuất `new_outcomes` (khóa M1, M2..., `code` dạng CLO1, mô tả bắt đầu bằng động từ; tối đa 4).\n"
        "- `bloom` ∈ REMEMBER/UNDERSTAND/APPLY/ANALYZE/EVALUATE/CREATE theo việc sinh viên phải làm để trả lời "
        "(nhớ lại định nghĩa = REMEMBER, giải thích = UNDERSTAND, tính toán / áp dụng quy tắc = APPLY, so sánh / tìm lỗi = ANALYZE...).\n"
        "- `difficulty` ∈ EASY/MEDIUM/HARD với sinh viên đại học học xong nội dung.\n"
        'Cấu trúc JSON: {"questions": [{"number": 1, "topic": "T1", "outcome": "O1", "bloom": "UNDERSTAND", "difficulty": "MEDIUM"}], '
        '"new_topics": [{"key": "N1", "name": "...", "code": null}], "new_outcomes": []}\n\n'
        f"CHỦ ĐỀ:\n{topic_lines}\n\nCHUẨN ĐẦU RA:\n{outcome_lines}\n\nCÂU HỎI:\n{question_lines}"
    )


async def classify(ctx: JobContext, title: str, pending: list[dict[str, Any]], topics: list[dict[str, Any]],
                   outcomes: list[dict[str, Any]], course_id: str) -> dict[int, Classified]:
    """Phân loại theo lô; chủ đề / CLO mới của lô trước được đưa vào danh sách cho lô sau để dùng lại."""
    result: dict[int, Classified] = {}
    batches = [pending[i:i + BATCH] for i in range(0, len(pending), BATCH)]
    for index, batch in enumerate(batches):
        reply = await generate_json(
            [{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": _prompt(title, batch, topics, outcomes)}],
            ClassifyBatch,
            feature=ctx.spec.feature,
            user_id=ctx.job["requested_by"],
            course_id=course_id,
            stats=ctx.stats,
            temperature=0.2,
            max_tokens=4000,
        )
        renamed: dict[str, str] = {}
        for topic in reply.new_topics:
            existing = next((t for t in topics if t["name"].strip().lower() == topic.name.strip().lower()), None)
            if existing:
                renamed[topic.key] = existing["key"]
                continue
            key = f"N{sum(1 for t in topics if t['new']) + 1}"
            renamed[topic.key] = key
            topics.append({"key": key, "id": None, "code": topic.code, "name": topic.name.strip(), "new": True})
        allow_outcomes = not any(not o["new"] for o in outcomes)
        for outcome in reply.new_outcomes if allow_outcomes else []:
            existing = next((o for o in outcomes if o["code"].strip().lower() == outcome.code.strip().lower()), None)
            if existing:
                renamed[outcome.key] = existing["key"]
                continue
            key = f"M{sum(1 for o in outcomes if o['new']) + 1}"
            renamed[outcome.key] = key
            outcomes.append({"key": key, "id": None, "code": outcome.code.strip(), "description": outcome.description.strip(), "new": True})
        topic_keys = {t["key"] for t in topics}
        outcome_keys = {o["key"] for o in outcomes}
        numbers = {q["number"] for q in batch}
        for item in reply.questions:
            if item.number not in numbers:
                continue
            topic = renamed.get(item.topic or "", item.topic)
            outcome = renamed.get(item.outcome or "", item.outcome)
            result[item.number] = item.model_copy(update={
                "topic": topic if topic in topic_keys else None,
                "outcome": outcome if outcome in outcome_keys else None,
            })
        await ctx.progress(15 + 75 * (index + 1) // len(batches))
    return result


# ---------------------------------------------------------------- tác vụ


async def source_text(request: GenerationRequest) -> str:
    if not request.quiz_id:
        raise GenerationError("Cần mở từ một quiz để AI lập ma trận đề.")
    data = await load_quiz(request.quiz_id)
    if not data["questions"]:
        raise GenerationError("Quiz chưa có câu hỏi nào để lập ma trận.")
    digest = [
        {k: (hashlib.sha1((q.get(k) or "").encode()).hexdigest() if k in ("content", "explanation") else q.get(k)) for k in q}
        for q in data["questions"]
    ]
    return json.dumps({"questions": digest, "topics": data["topics"], "outcomes": data["outcomes"]}, sort_keys=True, ensure_ascii=False, default=str)


async def run(ctx: JobContext) -> dict[str, Any]:
    params = QuizBlueprintParams.model_validate(ctx.params)
    quiz_id = ctx.job["quiz_id"]
    if not quiz_id:
        raise GenerationError("Cần mở từ một quiz để AI lập ma trận đề.")
    data = await load_quiz(quiz_id)
    if not data["questions"]:
        raise GenerationError("Quiz chưa có câu hỏi nào để lập ma trận.")
    topics, outcomes = data["topics"], data["outcomes"]
    topic_by_id = {t["id"]: t["key"] for t in topics}
    outcome_by_id = {o["id"]: o["key"] for o in outcomes}
    items = []
    for number, question in enumerate(data["questions"], start=1):
        content = (question["content"] or "").strip() or "[Câu hỏi dạng hình ảnh / mã nguồn]"
        explanation = (question["explanation"] or "").strip()
        items.append({
            "id": question["id"], "number": number, "type": question["type"], "points": float(question["points"] or 1),
            "preview": (content + (f"\nGiải thích: {explanation}" if explanation else ""))[:PREVIEW_CHARS],
            "topic": topic_by_id.get(question["topic_id"]), "outcome": outcome_by_id.get(question["learning_outcome_id"]),
            "bloom": question["bloom"], "difficulty": question["difficulty"],
            "pending": _missing(question, params.reclassify),
        })
    await ctx.progress(10)

    pending = [item for item in items if item["pending"]]
    labels = await classify(ctx, data["title"], pending, topics, outcomes, ctx.job["course_id"]) if pending else {}
    unresolved = 0
    for item in items:
        guess = labels.get(item["number"])
        changed = []
        for field, value in (("topic", guess.topic if guess else None), ("outcome", guess.outcome if guess else None),
                             ("bloom", guess.bloom if guess else None), ("difficulty", guess.difficulty if guess else None)):
            if value and (params.reclassify or not item[field]) and value != item[field]:
                item[field] = value
                changed.append(field)
        item["changed"] = changed
        if item["pending"] and not guess:
            unresolved += 1
        del item["pending"]

    # Chỉ giữ chủ đề / CLO mới thực sự được dùng.
    used_topics = {item["topic"] for item in items}
    used_outcomes = {item["outcome"] for item in items}
    topics = [t for t in topics if not t["new"] or t["key"] in used_topics]
    outcomes = [o for o in outcomes if not o["new"] or o["key"] in used_outcomes]
    for item in items:
        item["preview"] = item["preview"].split("\nGiải thích:")[0][:200]

    notes = []
    if unresolved:
        notes.append(f"AI chưa phân loại được {unresolved} câu; các câu này giữ nhãn hiện có (hoặc để trống).")
    if any(not item["topic"] for item in items) and "topic" in params.group_by:
        notes.append("Một số câu chưa có chủ đề nên nằm ở dòng “Tất cả chủ đề”.")
    if not pending:
        notes.append("Mọi câu đã có đủ nhãn: ma trận được lập từ nhãn hiện có, không gọi AI.")
    rows = build_rows(items, params.group_by)
    return {
        "title": f"Ma trận – {data['title']}"[:200],
        "group_by": params.group_by,
        "questions": items,
        "topics": topics,
        "outcomes": outcomes,
        "rows": rows,
        "notes": notes,
    }


SPEC = register(GeneratorSpec(
    kind="QUIZ_BLUEPRINT",
    version="blueprint-v1",
    audience="staff",
    feature="GEN_QUIZ",
    needs_lesson=False,
    source_text=source_text,
    run=run,
    params_model=QuizBlueprintParams,
))
