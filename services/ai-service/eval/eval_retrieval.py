"""Đánh giá phần truy xuất của RAG trên khóa demo DEMO-LA.

Chạy (trong services/ai-service, khi Qdrant + DB đang chạy và khóa demo đã được index):
    .venv/Scripts/python -m eval.eval_retrieval

Đo:
- Recall@1/@3/@5: bài học đúng có nằm trong top-k đoạn truy xuất được không.
- Phân bố điểm cosine (dense) của đoạn tốt nhất cho câu trong phạm vi và ngoài phạm vi
  -> chọn ngưỡng "không có trong tài liệu" cho AI Tutor (NO_SOURCE_THRESHOLD).
"""

from __future__ import annotations

import asyncio
import json
import statistics
from pathlib import Path

from sqlalchemy import text

from app.db import connect
from app.rag.retrieve import has_relevant_source, retrieve

EVAL_DIR = Path(__file__).resolve().parent


async def main() -> None:
    spec = json.loads((EVAL_DIR / "demo_la_questions.json").read_text(encoding="utf-8"))
    async with connect() as conn:
        course_id = (await conn.execute(text("SELECT id FROM courses WHERE course_code = :c"), {"c": spec["course_code"]})).scalar()
    if not course_id:
        print("Chưa có khóa demo: chạy `npm run seed:analytics-demo` trước.")
        return

    ranks: list[int | None] = []
    in_scores: list[float] = []
    accepted_in = 0
    rejected_out = 0
    for item in spec["in_scope"]:
        hits = await retrieve(item["q"], [course_id], limit=5)
        titles = [h.lesson_title for h in hits]
        rank = titles.index(item["lesson"]) + 1 if item["lesson"] in titles else None
        ranks.append(rank)
        top = max((h.dense_score or 0) for h in hits) if hits else 0
        in_scores.append(top)
        accepted_in += has_relevant_source(hits, item["q"])
        print(f"  {'OK ' if rank == 1 else ('~' + str(rank) + ' ' if rank else 'MISS')} {top:.3f}  {item['q'][:60]}")

    out_scores: list[float] = []
    for q in spec["out_of_scope"]:
        hits = await retrieve(q, [course_id], limit=5)
        top = max((h.dense_score or 0) for h in hits) if hits else 0
        out_scores.append(top)
        rejected_out += not has_relevant_source(hits, q)
        print(f"  OUT  {top:.3f}  {q}")

    n = len(ranks)
    for k in (1, 3, 5):
        print(f"Recall@{k}: {sum(1 for r in ranks if r and r <= k) / n:.2f}")
    print(f"Cosine top-1 trong phạm vi : min {min(in_scores):.3f}  median {statistics.median(in_scores):.3f}")
    print(f"Cosine top-1 ngoài phạm vi : max {max(out_scores):.3f}  median {statistics.median(out_scores):.3f}")
    print(f"Cổng 'có nguồn liên quan': nhận {accepted_in}/{n} câu trong phạm vi, từ chối {rejected_out}/{len(out_scores)} câu ngoài phạm vi")


if __name__ == "__main__":
    asyncio.run(main())
