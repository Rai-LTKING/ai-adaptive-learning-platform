import asyncio

from app.rag import ingest, reindex


async def test_reindex_runs_every_item_counts_outcomes_and_blocks_overlap(monkeypatch):
    async def targets(course_id):
        return ["m1", "m2"], ["l1", "l2", "l3"]

    gate = asyncio.Event()

    async def fake_material(material_id):
        await gate.wait()
        if material_id == "m2":
            raise RuntimeError("tải file thất bại")
        return ingest.IngestOutcome(status="PROCESSED", chunks=4)

    async def fake_lesson(lesson_id):
        return ingest.IngestOutcome(status="SKIPPED") if lesson_id == "l3" else ingest.IngestOutcome(status="PROCESSED", chunks=2)

    monkeypatch.setattr(reindex, "_targets", targets)
    monkeypatch.setattr(ingest, "ingest_material", fake_material)
    monkeypatch.setattr(ingest, "ingest_lesson", fake_lesson)
    monkeypatch.setattr(reindex, "progress", reindex.ReindexProgress())

    assert await reindex.start() == {"materials": 2, "lessons": 3}
    assert reindex.status()["running"] is True
    assert await reindex.start() is None  # lượt thứ hai bị chặn khi lượt đầu chưa xong

    gate.set()
    await reindex._task
    state = reindex.status()
    assert state["running"] is False and state["finished_at"]
    assert (state["total"], state["done"], state["processed"], state["skipped"], state["failed"]) == (5, 5, 3, 1, 1)
    assert state["chunks"] == 8
    assert state["errors"] == ["material m2: tải file thất bại"]
