"""Sửa file .env tại chỗ: thay giá trị các key, giữ nguyên comment và thứ tự dòng."""

from __future__ import annotations

import re

_LINE = re.compile(r"^(?P<key>[A-Z][A-Z0-9_]*)=")


def _format(value: str) -> str:
    return f'"{value}"' if any(ch in value for ch in " #'\"") else value


def update_env_text(text: str, updates: dict[str, str], anchor: str | None = None) -> str:
    """Trả về nội dung mới.

    - Key đã có (dòng `KEY=...` không bị comment): thay giá trị ở lần xuất hiện đầu tiên.
    - Key chưa có: chèn ngay sau dòng của `anchor` (hoặc sau key cuối cùng vừa cập nhật), nếu không
      có thì thêm vào cuối file.
    """
    lines = text.splitlines()
    remaining = dict(updates)
    last_touched: int | None = None
    for index, line in enumerate(lines):
        match = _LINE.match(line)
        if match and match.group("key") in remaining:
            key = match.group("key")
            lines[index] = f"{key}={_format(remaining.pop(key))}"
            last_touched = index

    if remaining:
        insert_at: int | None = None
        if anchor:
            for index, line in enumerate(lines):
                match = _LINE.match(line)
                if match and match.group("key") == anchor:
                    insert_at = index + 1
        if insert_at is None and last_touched is not None:
            insert_at = last_touched + 1
        new_lines = [f"{key}={_format(value)}" for key, value in remaining.items()]
        if insert_at is None:
            if lines and lines[-1].strip():
                lines.append("")
            lines.extend(new_lines)
        else:
            lines[insert_at:insert_at] = new_lines

    return "\n".join(lines) + "\n"
