from datetime import datetime, timedelta, timezone

from fastapi.encoders import jsonable_encoder

from app import json_time


def test_naive_datetimes_are_encoded_as_utc():
    json_time.install()
    naive = datetime(2026, 11, 29, 10, 31, 0)
    aware = datetime(2026, 11, 29, 17, 31, 0, tzinfo=timezone(timedelta(hours=7)))
    assert jsonable_encoder({"created_at": naive}) == {"created_at": "2026-11-29T10:31:00+00:00"}
    assert jsonable_encoder([aware]) == ["2026-11-29T17:31:00+07:00"]
