import asyncio
import time

from app.deps.auth import CurrentUser
from app.routes import adaptive


async def test_recommendations_refresh_courses_in_parallel(monkeypatch):
    refreshed: list[str] = []

    async def slow_refresh(user_id: str, course_id: str) -> None:
        await asyncio.sleep(0.2)
        refreshed.append(course_id)

    async def courses(_user):
        return ["c1", "c2", "c3", "c4"]

    async def nothing(*_args, **_kwargs):
        return None

    async def active(_user_id, course_ids, _limit, _now):
        return [{"id": f"r-{cid}", "course_id": cid, "reason_code": "WEAK", "item_type": "LESSON", "item_id": "l", "score": 0.5} for cid in course_ids]

    async def shown(items, _now):
        return items

    tracked: list[str] = []

    async def track(_user, _event, item, **_extra):
        tracked.append(item["id"])

    monkeypatch.setattr(adaptive.service, "ensure_fresh", slow_refresh)
    monkeypatch.setattr(adaptive, "accessible_course_ids", courses)
    monkeypatch.setattr(adaptive.recommend, "expire_overdue", nothing)
    monkeypatch.setattr(adaptive.recommend, "active_recommendations", active)
    monkeypatch.setattr(adaptive.recommend, "mark_shown", shown)
    monkeypatch.setattr(adaptive, "track", track)

    started = time.perf_counter()
    result = await adaptive.get_recommendations(course_id=None, user_id=None, limit=10, user=CurrentUser(id="s1", role="STUDENT", full_name="SV"))
    elapsed = time.perf_counter() - started

    assert sorted(refreshed) == ["c1", "c2", "c3", "c4"]
    assert elapsed < 0.6, f"courses were refreshed one after another ({elapsed:.2f}s)"
    assert len(result["data"]["items"]) == 4
    assert sorted(tracked) == ["r-c1", "r-c2", "r-c3", "r-c4"]
