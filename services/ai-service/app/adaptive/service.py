"""Điều phối Adaptive Learning cho một sinh viên trong một khóa: mức thành thạo -> lộ trình gợi ý -> realtime."""

from __future__ import annotations

import logging

from .mastery import recompute_mastery

log = logging.getLogger(__name__)


async def refresh(user_id: str, course_id: str, *, recompute_mastery: bool = True) -> None:
    if recompute_mastery:
        units = await recompute_mastery_for(user_id, course_id)
        log.info("Mastery %s/%s: %d đơn vị kiến thức", user_id[:8], course_id[:8], len(units))


async def recompute_mastery_for(user_id: str, course_id: str):
    return await recompute_mastery(user_id, course_id)
