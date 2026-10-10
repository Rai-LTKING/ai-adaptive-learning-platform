"""Adaptive Engine: xếp hạng gợi ý lộ trình cho một sinh viên trong một khóa (tuần 12).

Mỗi ứng viên có 4 yếu tố trong khoảng 0–1, ghép thành điểm xếp hạng:

    score = 0.35·urgency + 0.30·need + 0.20·sequence + 0.15·peer_success

- urgency      = 1 − giờ_còn_lại / 72 cho bài tập/quiz sắp hết hạn mà chưa nộp; mục khác = 0.
- need         = 1 − mastery của chủ đề/bài liên quan (chưa có bằng chứng thì mastery = 0.5, prior Bayes).
- sequence     = 1 nếu mục nằm trên đường học: bài kế tiếp chưa học, hoặc bài đã học trước nó cần ôn lại.
- peer_success = tỷ lệ bạn cùng khóa có điểm TB ≥ 7 trong số người đã học bài đó. Dưới 5 người thì
                 bỏ yếu tố này và chia lại trọng số cho 3 yếu tố còn lại.

Lý do hiển thị theo mẫu cố định (không gọi LLM): DEADLINE, REMEDIATE, PRACTICE, NEXT, REVIEW_FLASHCARDS.

Vòng đời (bảng adaptive_learning_paths): PENDING → ACCEPTED (SV bấm) → DONE (tự chuyển khi nộp bài,
hoàn thành bài, hoặc chủ đề yếu đã vững). SKIPPED: không gợi ý lại mục đó trong 3 ngày.
EXPIRED: quá hạn hoặc không còn phù hợp.
"""

from __future__ import annotations

import json
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import text

from ..config import get_settings
from ..db import connect, transaction
from ..rag.retrieve import retrieve
from ..state import ModelState
from .mastery import UNKNOWN_MASTERY, mastery_view

WEIGHTS = {"urgency": 0.35, "need": 0.30, "sequence": 0.20, "peer_success": 0.15}
DEADLINE_WINDOW_HOURS = 72.0
WEAK_MASTERY = 0.6
WEAK_CORRECT_RATIO = 0.65
MIN_WEAK_EVIDENCE = 2
MAX_REMEDIATE = 3
SKIP_COOLDOWN = timedelta(days=3)
DEFAULT_TTL = timedelta(days=7)
PEER_MIN_SAMPLE = 5
PEER_GOOD_SCORE = 7.0
TOP_N = 5
PRACTICE_COUNT = 5
PRACTICE_COOLDOWN = timedelta(hours=24)
FLASHCARD_FULL_URGENCY = 20  # từ 20 thẻ đến hạn trở lên coi là gấp nhất
ACTIVE_STATUSES = ("PENDING", "ACCEPTED")
VN_TZ = timezone(timedelta(hours=7))


@dataclass(frozen=True)
class Lesson:
    id: str
    title: str
    order_index: int


@dataclass
class CourseState:
    user_id: str
    course_id: str
    now: datetime
    lessons: list[Lesson]
    completed_lessons: set[str]
    lesson_units: dict[str, list[str]]  # bài -> các đơn vị kiến thức (chủ đề gắn với bài + lesson:<id>)
    units: dict[str, dict]  # đơn vị -> dòng mastery_view
    deadlines: list[dict]  # bài tập / quiz hết hạn trong 72 giờ mà SV chưa nộp
    submitted_assignments: set[str] = field(default_factory=set)
    finished_quizzes: set[str] = field(default_factory=set)
    peer_success: dict[str, float] = field(default_factory=dict)
    materials: dict[str, dict] = field(default_factory=dict)  # đơn vị yếu -> tài liệu nên đọc
    ai_enabled: bool = True
    bank_topics: dict[str, int] = field(default_factory=dict)  # chủ đề -> số câu trong ngân hàng đề
    practiced_at: dict[str, datetime] = field(default_factory=dict)  # "topic:<id>" / "lesson:<id>" -> lần luyện gần nhất
    due_cards: int = 0  # thẻ ghi nhớ đến hạn ôn trong khóa

    def next_lesson(self) -> Lesson | None:
        return next((lesson for lesson in self.lessons if lesson.id not in self.completed_lessons), None)

    def lesson(self, lesson_id: str) -> Lesson | None:
        return next((lesson for lesson in self.lessons if lesson.id == lesson_id), None)

    def weak_units(self) -> list[dict]:
        weak = [u for u in self.units.values() if is_weak(u)]
        return sorted(weak, key=lambda u: u["mastery"])[:MAX_REMEDIATE]

    def lesson_need(self, lesson_id: str | None) -> float:
        """1 − mastery yếu nhất trong các đơn vị của bài; chưa có bằng chứng thì dùng prior 0.5."""
        known = [self.units[key]["mastery"] for key in self.lesson_units.get(lesson_id or "", []) if key in self.units]
        return 1 - (min(known) if known else UNKNOWN_MASTERY)


def correct_ratio(unit: dict) -> float:
    total = float(unit.get("total_weight") or 0)
    return float(unit.get("correct_weight") or 0) / total if total else 0.0


def is_weak(unit: dict) -> bool:
    """Chủ đề cần ôn: mastery dưới 0.6 VÀ tỷ lệ đúng (có trọng số) dưới 65%, với ít nhất 2 câu đã chấm.

    Điều kiện tỷ lệ đúng tránh trường hợp làm đúng 2/3 câu nhưng mastery còn thấp chỉ vì ít bằng chứng
    (làm mượt Bayes kéo về 0.5), khi đó nhắc "nên xem lại" là không hợp lý.
    """
    return unit["evidence_count"] >= MIN_WEAK_EVIDENCE and unit["mastery"] < WEAK_MASTERY and correct_ratio(unit) < WEAK_CORRECT_RATIO


@dataclass
class Candidate:
    reason_code: str
    item_type: str
    item_id: str
    factors: dict[str, float | None]
    payload: dict[str, Any]
    expires_at: datetime | None
    lesson_id: str | None = None

    @property
    def key(self) -> tuple[str, str, str]:
        return (self.reason_code, self.item_type, self.item_id)

    @property
    def score(self) -> float:
        return rank_score(self.factors)


def rank_score(factors: dict[str, float | None]) -> float:
    present = {name: value for name, value in factors.items() if value is not None}
    weight = sum(WEIGHTS[name] for name in present)
    if weight == 0:
        return 0.0
    return round(sum(WEIGHTS[name] * min(1.0, max(0.0, value)) for name, value in present.items()) / weight, 4)


def urgency(hours_left: float) -> float:
    return min(1.0, max(0.0, 1 - hours_left / DEADLINE_WINDOW_HOURS))


def duration_text(hours: float) -> str:
    if hours < 1:
        return "chưa đầy 1 giờ"
    if hours < 48:
        return f"{round(hours)} giờ"
    return f"{round(hours / 24)} ngày"


def reasoning(reason_code: str, payload: dict, now: datetime) -> str:
    """Câu giải thích theo mẫu; DEADLINE tính lại thời gian còn lại mỗi lần hiển thị."""
    if reason_code == "DEADLINE":
        due = datetime.fromisoformat(payload["due_at"])
        left = duration_text(max(0.0, (due - now).total_seconds() / 3600))
        if payload["kind"] == "ASSIGNMENT":
            return f"Bài tập “{payload['title']}” hết hạn sau {left}, bạn chưa nộp."
        return f"Bài kiểm tra “{payload['title']}” đóng sau {left}, bạn chưa làm."
    if reason_code == "REMEDIATE":
        subject = f"chủ đề “{payload['unit_name']}”" if payload.get("topic_id") else f"của bài “{payload['unit_name']}”"
        material = payload.get("material")
        doc = ""
        if material:
            doc = f"tài liệu “{material['title']}”" + (f" (trang {material['page']})" if material.get("page") else "")
        lesson = payload.get("lesson")
        if lesson:
            verb = "xem lại" if lesson.get("completed") else "học"
            action = f"{verb} bài này" if not payload.get("topic_id") else f"{verb} bài “{lesson['title']}”"
            action += f" và {doc}" if doc else ""
        else:
            action = f"đọc {doc}"
        return f"Bạn đúng {payload['correct_pct']}% câu {subject}, nên {action}."
    if reason_code == "PRACTICE":
        subject = f"chủ đề “{payload['unit_name']}”" if payload.get("topic_id") else f"của bài “{payload['unit_name']}”"
        return f"Luyện {payload['count']} câu {subject} để củng cố (mức thành thạo hiện tại {round(payload['mastery'] * 100)}%)."
    if reason_code == "NEXT":
        return f"Bài tiếp theo: “{payload['lesson']['title']}”."
    if reason_code == "REVIEW_FLASHCARDS":
        return f"{payload['due_count']} thẻ ghi nhớ đến hạn ôn hôm nay."
    return payload.get("reasoning", "")


def deadline_candidates(state: CourseState) -> list[Candidate]:
    result = []
    for item in state.deadlines:
        hours_left = (item["due_at"] - state.now).total_seconds() / 3600
        if not 0 < hours_left <= DEADLINE_WINDOW_HOURS:
            continue
        result.append(Candidate(
            "DEADLINE", item["kind"], item["id"],
            {"urgency": urgency(hours_left), "need": state.lesson_need(item.get("lesson_id")), "sequence": 0.0, "peer_success": None},
            {"kind": item["kind"], "title": item["title"], "due_at": item["due_at"].isoformat(), "lesson_id": item.get("lesson_id")},
            item["due_at"],
            item.get("lesson_id"),
        ))
    return result


def remediate_candidates(state: CourseState, next_lesson: Lesson | None) -> list[Candidate]:
    result: list[Candidate] = []
    seen: set[tuple[str, str]] = set()
    for unit in state.weak_units():
        lesson_ref = (unit.get("lessons") or [None])[0]
        lesson = state.lesson(lesson_ref["id"]) if lesson_ref else None
        material = state.materials.get(unit["unit_key"])
        if lesson:
            item_type, item_id = "LESSON", lesson.id
        elif material:
            item_type, item_id = "MATERIAL", material["id"]
        else:
            continue
        if (item_type, item_id) in seen:
            continue
        seen.add((item_type, item_id))
        on_path = lesson is None or next_lesson is None or lesson.order_index <= next_lesson.order_index
        payload = {
            "unit_key": unit["unit_key"],
            "topic_id": unit.get("topic_id"),
            "unit_name": unit["name"],
            "mastery": round(float(unit["mastery"]), 4),
            "correct_pct": round(100 * correct_ratio(unit)),
            "evidence_count": unit["evidence_count"],
            "lesson": {"id": lesson.id, "title": lesson.title, "completed": lesson.id in state.completed_lessons} if lesson else None,
            "material": material,
        }
        result.append(Candidate(
            "REMEDIATE", item_type, item_id,
            {"urgency": 0.0, "need": 1 - float(unit["mastery"]), "sequence": 1.0 if on_path else 0.5,
             "peer_success": state.peer_success.get(lesson.id) if lesson else None},
            payload,
            state.now + DEFAULT_TTL,
            lesson.id if lesson else None,
        ))
    return result


def practice_candidates(state: CourseState) -> list[Candidate]:
    """Luyện tập cho chủ đề yếu: cần có câu trong ngân hàng đề hoặc khóa bật AI; vừa luyện trong 24 giờ thì chưa gợi ý lại."""
    result = []
    for unit in state.weak_units():
        key = unit["unit_key"]
        practiced = state.practiced_at.get(key)
        if practiced and state.now - practiced < PRACTICE_COOLDOWN:
            continue
        topic_id = unit.get("topic_id")
        if not state.ai_enabled and not state.bank_topics.get(topic_id or ""):
            continue
        lesson_id = None if topic_id else unit.get("lesson_id")
        result.append(Candidate(
            "PRACTICE", "PRACTICE", topic_id or lesson_id,
            {"urgency": 0.0, "need": 1 - float(unit["mastery"]), "sequence": 0.5, "peer_success": None},
            {"unit_key": key, "topic_id": topic_id, "lesson_id": lesson_id, "unit_name": unit["name"], "mastery": round(float(unit["mastery"]), 4),
             "count": PRACTICE_COUNT},
            state.now + DEFAULT_TTL,
        ))
    return result


def flashcard_candidates(state: CourseState) -> list[Candidate]:
    """Ôn thẻ: càng nhiều thẻ đến hạn càng gấp; hết hạn cuối ngày (ngày mai tính lại)."""
    if state.due_cards <= 0:
        return []
    end_of_day = (state.now.astimezone(VN_TZ).replace(hour=23, minute=59, second=0, microsecond=0)).astimezone(timezone.utc)
    return [Candidate(
        "REVIEW_FLASHCARDS", "FLASHCARDS", state.course_id,
        {"urgency": min(1.0, state.due_cards / FLASHCARD_FULL_URGENCY), "need": 1 - UNKNOWN_MASTERY, "sequence": 0.0, "peer_success": None},
        {"due_count": state.due_cards},
        end_of_day,
    )]


def next_candidate(state: CourseState, lesson: Lesson | None, taken: set[str]) -> list[Candidate]:
    if lesson is None or lesson.id in taken:
        return []
    return [Candidate(
        "NEXT", "LESSON", lesson.id,
        {"urgency": 0.0, "need": state.lesson_need(lesson.id), "sequence": 1.0, "peer_success": state.peer_success.get(lesson.id)},
        {"lesson": {"id": lesson.id, "title": lesson.title, "order_index": lesson.order_index}},
        state.now + DEFAULT_TTL,
        lesson.id,
    )]


def build_candidates(state: CourseState) -> list[Candidate]:
    next_lesson = state.next_lesson()
    remediate = remediate_candidates(state, next_lesson)
    candidates = deadline_candidates(state) + remediate + practice_candidates(state) + flashcard_candidates(state)
    candidates += next_candidate(state, next_lesson, {c.lesson_id for c in remediate if c.lesson_id})
    for candidate in candidates:
        candidate.payload["factors"] = {name: (round(value, 4) if value is not None else None) for name, value in candidate.factors.items()}
    return sorted(candidates, key=lambda c: c.score, reverse=True)


def resolve_status(row: dict, state: CourseState) -> str:
    """Gợi ý đang mở nhưng không còn là ứng viên: đã làm xong (DONE) hay hết hiệu lực (EXPIRED)."""
    payload = row.get("payload") or {}
    if row["item_type"] == "ASSIGNMENT" and row["item_id"] in state.submitted_assignments:
        return "DONE"
    if row["item_type"] == "QUIZ" and row["item_id"] in state.finished_quizzes:
        return "DONE"
    if row["reason_code"] == "NEXT" and row["item_id"] in state.completed_lessons:
        return "DONE"
    if row["reason_code"] == "REVIEW_FLASHCARDS" and state.due_cards == 0:
        return "DONE"
    if row["reason_code"] in ("REMEDIATE", "PRACTICE"):
        unit = state.units.get(payload.get("unit_key", ""))
        if unit and not is_weak(unit):
            return "DONE"
    if row["reason_code"] == "PRACTICE":
        practiced = state.practiced_at.get(payload.get("unit_key", ""))
        created = row.get("created_at")
        if practiced and (created is None or practiced >= _utc(created)):
            return "DONE"
    return "EXPIRED"


# ---------------------------------------------------------------- dữ liệu


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _naive(value: datetime | None) -> datetime | None:
    return value.astimezone(timezone.utc).replace(tzinfo=None) if value else None


async def load_state(user_id: str, course_id: str, now: datetime) -> CourseState:
    params = {"u": user_id, "c": course_id}
    async with connect() as conn:
        lessons = (await conn.execute(
            text("SELECT id, title, order_index FROM lessons WHERE course_id = :c ORDER BY order_index, created_at"), params,
        )).all()
        completed = (await conn.execute(
            text("SELECT lc.lesson_id FROM lesson_completions lc JOIN lessons l ON l.id = lc.lesson_id WHERE lc.user_id = :u AND l.course_id = :c"), params,
        )).scalars().all()
        links = (await conn.execute(
            text("SELECT lt.lesson_id, lt.topic_id FROM lesson_topics lt JOIN lessons l ON l.id = lt.lesson_id WHERE l.course_id = :c"), params,
        )).all()
        assignments = (await conn.execute(
            text(
                """
                SELECT a.id, a.title, a.due_date, a.lesson_id, s.status::text AS submission
                FROM assignments a
                LEFT JOIN assignment_submissions s ON s.assignment_id = a.id AND s.user_id = :u
                WHERE a.course_id = :c
                """
            ),
            params,
        )).mappings().all()
        quizzes = (await conn.execute(
            text(
                """
                SELECT z.id, z.title, z.due_date, z.start_date, z.lesson_id, z.status::text AS status,
                       EXISTS (SELECT 1 FROM quiz_attempts t WHERE t.quiz_id = z.id AND t.user_id = :u
                               AND t.status::text IN ('COMPLETED', 'PENDING_MANUAL', 'AUTO_GRADING')) AS finished
                FROM quizzes z LEFT JOIN lessons l ON l.id = z.lesson_id
                WHERE COALESCE(z.course_id, l.course_id) = :c AND z.quiz_type::text <> 'PRACTICE'
                """
            ),
            params,
        )).mappings().all()
        practiced = (await conn.execute(
            text(
                """
                SELECT topic_id, lesson_id, MAX(completed_at) AS at FROM practice_sessions
                WHERE user_id = :u AND course_id = :c AND status = 'COMPLETED' GROUP BY topic_id, lesson_id
                """
            ),
            params,
        )).mappings().all()
        bank = (await conn.execute(
            text(
                """
                SELECT r.topic_id, COUNT(*) AS n FROM question_bank_revisions r
                JOIN question_bank_items i ON i.id = r.item_id AND r.version = i.current_version
                WHERE i.course_id = :c AND NOT i.is_archived AND r.topic_id IS NOT NULL GROUP BY r.topic_id
                """
            ),
            params,
        )).all()
        ai_enabled = (await conn.execute(text("SELECT ai_enabled FROM courses WHERE id = :c"), params)).scalar()
        due_cards = (await conn.execute(
            text(
                """
                SELECT COUNT(*) FROM flashcards f JOIN lessons l ON l.id = f.lesson_id
                WHERE f.user_id = :u AND COALESCE(f.course_id, l.course_id) = :c AND f.next_review_at <= :now
                """
            ),
            {**params, "now": _naive(now)},
        )).scalar()
        peers = (await conn.execute(
            text(
                """
                SELECT lc.lesson_id, COUNT(*) AS peers, COUNT(*) FILTER (WHERE m.avg_score >= :good) AS good
                FROM lesson_completions lc
                JOIN lessons l ON l.id = lc.lesson_id AND l.course_id = :c
                JOIN student_course_metrics m ON m.user_id = lc.user_id AND m.course_id = :c AND m.avg_score IS NOT NULL
                WHERE lc.user_id <> :u
                GROUP BY lc.lesson_id
                """
            ),
            {**params, "good": PEER_GOOD_SCORE},
        )).all()

    lesson_units: dict[str, list[str]] = {row.id: [f"lesson:{row.id}"] for row in lessons}
    for link in links:
        lesson_units.setdefault(link.lesson_id, []).insert(0, f"topic:{link.topic_id}")
    deadlines = [
        {"kind": "ASSIGNMENT", "id": a["id"], "title": a["title"], "due_at": _utc(a["due_date"]), "lesson_id": a["lesson_id"]}
        for a in assignments if a["submission"] in (None, "NOT_SUBMITTED")
    ] + [
        {"kind": "QUIZ", "id": q["id"], "title": q["title"], "due_at": _utc(q["due_date"]), "lesson_id": q["lesson_id"]}
        for q in quizzes
        if q["status"] == "PUBLISHED" and q["due_date"] is not None and not q["finished"] and (q["start_date"] is None or _utc(q["start_date"]) <= now)
    ]
    return CourseState(
        user_id=user_id,
        course_id=course_id,
        now=now,
        lessons=[Lesson(row.id, row.title, row.order_index) for row in lessons],
        completed_lessons=set(completed),
        lesson_units=lesson_units,
        units={row["unit_key"]: dict(row) for row in await mastery_view(user_id, course_id)},
        deadlines=deadlines,
        submitted_assignments={a["id"] for a in assignments if a["submission"] not in (None, "NOT_SUBMITTED")},
        finished_quizzes={q["id"] for q in quizzes if q["finished"]},
        peer_success={row.lesson_id: round(row.good / row.peers, 4) for row in peers if row.peers >= PEER_MIN_SAMPLE},
        ai_enabled=bool(ai_enabled),
        due_cards=int(due_cards or 0),
        bank_topics={row.topic_id: int(row.n) for row in bank},
        practiced_at={
            (f"topic:{row['topic_id']}" if row["topic_id"] else f"lesson:{row['lesson_id']}"): _utc(row["at"])
            for row in practiced if row["at"] and (row["topic_id"] or row["lesson_id"])
        },
    )


async def attach_materials(state: CourseState) -> None:
    """Tài liệu nên đọc cho mỗi chủ đề yếu: semantic search theo tên chủ đề trong khóa (bỏ qua nếu model chưa sẵn sàng)."""
    if not ModelState.ready.is_set():
        return
    min_dense = get_settings().rag_min_dense
    for unit in state.weak_units():
        try:
            hits = await retrieve(unit["name"], [state.course_id], limit=5)
        except Exception:  # noqa: BLE001 - Qdrant lỗi thì gợi ý vẫn chạy, chỉ thiếu tài liệu
            return
        hit = next((h for h in hits if h.source_type == "MATERIAL" and h.material_id and (h.dense_score or 0) >= min_dense), None)
        if hit:
            state.materials[unit["unit_key"]] = {
                "id": hit.material_id, "title": hit.source_title, "page": hit.page, "file_url": hit.file_url, "lesson_id": hit.lesson_id,
            }


def _json(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, default=str)


def _payload(value: Any) -> dict:
    if isinstance(value, dict):
        return value
    return json.loads(value) if value else {}


async def sync(state: CourseState, candidates: list[Candidate]) -> None:
    """Đồng bộ ứng viên mới vào bảng, giữ trạng thái của gợi ý đang mở (một tiến trình mỗi SV-khóa nhờ advisory lock)."""
    now = _naive(state.now)
    async with transaction() as conn:
        await conn.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": f"adaptive:{state.user_id}:{state.course_id}"})
        rows = (await conn.execute(
            text(
                """
                SELECT id, reason_code, item_type, item_id, status::text AS status, payload, created_at FROM adaptive_learning_paths
                WHERE user_id = :u AND course_id = :c
                  AND (status::text IN ('PENDING', 'ACCEPTED') OR (status::text = 'SKIPPED' AND skipped_at > :since))
                """
            ),
            {"u": state.user_id, "c": state.course_id, "since": now - SKIP_COOLDOWN},
        )).mappings().all()
        active = {(r["reason_code"], r["item_type"], r["item_id"]): r for r in rows if r["status"] in ACTIVE_STATUSES}
        skipped = {(r["reason_code"], r["item_type"], r["item_id"]) for r in rows if r["status"] == "SKIPPED"}
        keep: set[str] = set()
        for candidate in candidates:
            if candidate.key in skipped:
                continue
            values = {
                "score": candidate.score, "reasoning": reasoning(candidate.reason_code, candidate.payload, state.now),
                "payload": _json(candidate.payload), "expires": _naive(candidate.expires_at), "now": now,
            }
            row = active.get(candidate.key)
            if row:
                keep.add(row["id"])
                await conn.execute(
                    text(
                        """
                        UPDATE adaptive_learning_paths SET confidence_score = :score, reasoning = :reasoning, expires_at = :expires, updated_at = :now,
                            payload = CASE WHEN payload ? 'shown_at'
                                           THEN CAST(:payload AS jsonb) || jsonb_build_object('shown_at', payload->'shown_at')
                                           ELSE CAST(:payload AS jsonb) END
                        WHERE id = :id
                        """
                    ),
                    {**values, "id": row["id"]},
                )
            else:
                await conn.execute(
                    text(
                        """
                        INSERT INTO adaptive_learning_paths (id, user_id, course_id, recommended_lesson_id, item_type, item_id, reason_code,
                            confidence_score, reasoning, payload, status, expires_at, created_at, updated_at)
                        VALUES (:id, :u, :c, :lesson, :type, :item, :reason, :score, :reasoning, CAST(:payload AS jsonb), 'PENDING', :expires, :now, :now)
                        """
                    ),
                    {**values, "id": str(uuid.uuid4()), "u": state.user_id, "c": state.course_id, "lesson": candidate.lesson_id,
                     "type": candidate.item_type, "item": candidate.item_id, "reason": candidate.reason_code},
                )
        for row in active.values():
            if row["id"] in keep:
                continue
            outcome = resolve_status({**row, "payload": _payload(row["payload"])}, state)
            await conn.execute(
                text(
                    """
                    UPDATE adaptive_learning_paths SET status = CAST(:status AS "RecommendationStatus"), updated_at = :now,
                        completed_at = CASE WHEN :done THEN :now ELSE completed_at END
                    WHERE id = :id
                    """
                ),
                {"status": outcome, "done": outcome == "DONE", "now": now, "id": row["id"]},
            )


async def refresh_recommendations(user_id: str, course_id: str, now: datetime | None = None) -> None:
    state = await load_state(user_id, course_id, now or datetime.now(timezone.utc))
    await attach_materials(state)
    await sync(state, build_candidates(state))


# ---------------------------------------------------------------- đọc / thao tác


def serialize(row: dict, now: datetime) -> dict:
    payload = _payload(row["payload"])
    return {
        "id": row["id"],
        "course_id": row["course_id"],
        "course_title": row.get("course_title"),
        "reason_code": row["reason_code"],
        "item_type": row["item_type"],
        "item_id": row["item_id"],
        "score": round(float(row["confidence_score"]), 4),
        "reasoning": reasoning(row["reason_code"], payload, now) if row["reason_code"] == "DEADLINE" else row["reasoning"],
        "payload": {k: v for k, v in payload.items() if k != "shown_at"},
        "status": row["status"],
        "created_at": row["created_at"],
        "expires_at": row["expires_at"],
        "accepted_at": row["accepted_at"],
    }


async def expire_overdue(user_id: str, now: datetime) -> None:
    async with transaction() as conn:
        await conn.execute(
            text(
                """
                UPDATE adaptive_learning_paths SET status = 'EXPIRED', updated_at = :now
                WHERE user_id = :u AND status::text IN ('PENDING', 'ACCEPTED') AND expires_at IS NOT NULL AND expires_at < :now
                """
            ),
            {"u": user_id, "now": _naive(now)},
        )


async def active_recommendations(user_id: str, course_ids: list[str], limit: int = TOP_N, now: datetime | None = None) -> list[dict]:
    now = now or datetime.now(timezone.utc)
    if not course_ids:
        return []
    async with connect() as conn:
        rows = (await conn.execute(
            text(
                """
                SELECT r.id, r.course_id, c.title AS course_title, r.reason_code, r.item_type, r.item_id, r.confidence_score, r.reasoning,
                       r.payload, r.status::text AS status, r.created_at, r.expires_at, r.accepted_at
                FROM adaptive_learning_paths r JOIN courses c ON c.id = r.course_id
                WHERE r.user_id = :u AND r.course_id = ANY(:c) AND r.status::text IN ('PENDING', 'ACCEPTED')
                ORDER BY r.confidence_score DESC, r.created_at
                LIMIT :limit
                """
            ),
            {"u": user_id, "c": course_ids, "limit": limit},
        )).mappings().all()
    return [serialize(dict(row), now) for row in rows]


async def mark_shown(rows: list[dict], now: datetime) -> list[dict]:
    """Đánh dấu lần đầu hiển thị; trả về các gợi ý vừa hiển thị lần đầu (để ghi RECOMMENDATION_SHOWN)."""
    ids = [row["id"] for row in rows]
    if not ids:
        return []
    async with transaction() as conn:
        fresh = (await conn.execute(
            text(
                """
                UPDATE adaptive_learning_paths SET payload = COALESCE(payload, '{}'::jsonb) || jsonb_build_object('shown_at', CAST(:now AS text))
                WHERE id = ANY(:ids) AND NOT (COALESCE(payload, '{}'::jsonb) ? 'shown_at')
                RETURNING id
                """
            ),
            {"ids": ids, "now": now.isoformat()},
        )).scalars().all()
    return [row for row in rows if row["id"] in set(fresh)]


async def set_status(recommendation_id: str, user_id: str, action: str, now: datetime | None = None) -> dict | None:
    """SV bấm (ACCEPTED) hoặc bỏ qua (SKIPPED) một gợi ý đang mở của mình. Trả về dòng trước khi đổi."""
    now = now or datetime.now(timezone.utc)
    column = "accepted_at" if action == "ACCEPTED" else "skipped_at"
    allowed = ["PENDING"] if action == "ACCEPTED" else ["PENDING", "ACCEPTED"]
    async with transaction() as conn:
        row = (await conn.execute(
            text(
                """
                SELECT id, course_id, reason_code, item_type, item_id, status::text AS status, confidence_score, payload
                FROM adaptive_learning_paths WHERE id = :id AND user_id = :u FOR UPDATE
                """
            ),
            {"id": recommendation_id, "u": user_id},
        )).mappings().first()
        if row is None:
            return None
        if row["status"] in allowed:
            await conn.execute(
                text(f'UPDATE adaptive_learning_paths SET status = CAST(:s AS "RecommendationStatus"), {column} = :now, updated_at = :now WHERE id = :id'),
                {"s": action, "now": _naive(now), "id": recommendation_id},
            )
    return dict(row)
