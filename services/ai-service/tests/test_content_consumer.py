import pytest

from app.consumers import content_consumer
from app.rag import ingest


@pytest.fixture
def calls(monkeypatch):
    recorded: list[tuple[str, str]] = []

    def fake(name):
        async def _run(arg):
            recorded.append((name, arg))
        return _run

    for name in ("ingest_material", "remove_material", "move_material", "ingest_lesson", "remove_lesson", "remove_course"):
        monkeypatch.setattr(ingest, name, fake(name))
    return recorded


@pytest.mark.parametrize(
    ("routing_key", "payload", "expected"),
    [
        ("content.material.created", {"material_id": "m1"}, ("ingest_material", "m1")),
        ("content.material.reindex", {"material_id": "m1"}, ("ingest_material", "m1")),
        ("content.material.deleted", {"material_id": "m1"}, ("remove_material", "m1")),
        ("content.material.lesson_changed", {"material_id": "m1", "lesson_id": None}, ("move_material", "m1")),
        ("content.lesson.updated", {"lesson_id": "l1"}, ("ingest_lesson", "l1")),
        ("content.lesson.deleted", {"lesson_id": "l1"}, ("remove_lesson", "l1")),
        ("content.course.deleted", {"course_id": "c1"}, ("remove_course", "c1")),
    ],
)
async def test_content_events_are_routed(calls, routing_key, payload, expected):
    await content_consumer.handle(routing_key, payload)
    assert calls == [expected]


async def test_malformed_events_are_ignored(calls):
    await content_consumer.handle("content.material.created", {})
    await content_consumer.handle("content.unknown", {"material_id": "m1"})
    assert calls == []
