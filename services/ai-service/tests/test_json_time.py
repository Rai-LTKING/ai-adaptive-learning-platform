from datetime import datetime

from pydantic import TypeAdapter

from app.generation import jobs


def test_job_timestamps_reach_clients_with_utc_offset():
    """Route `-> dict` được pydantic chuyển JSON: mốc thời gian của job phải mang múi giờ để app không lệch 7 tiếng."""
    row = {"id": "j1", "course_id": "c1", "kind": "NOTES", "status": "QUEUED", "progress": 0, "params": {},
           "created_at": datetime(2026, 11, 29, 15, 13, 36, 455000), "updated_at": datetime(2026, 11, 29, 15, 13, 40), "approved_at": None}
    payload = TypeAdapter(dict).dump_python({"job": jobs.serialize(row)}, mode="json")
    assert payload["job"]["created_at"] == "2026-11-29T15:13:36.455000Z"
    assert payload["job"]["updated_at"] == "2026-11-29T15:13:40Z"
    assert payload["job"]["approved_at"] is None
