"""Header bảo mật và quy tắc CORS chung với các service Node (services/lms-api/src/middlewares/security.ts)."""

from __future__ import annotations

from typing import Any

# localhost và dải IP mạng nội bộ (máy dev, điện thoại cùng Wi-Fi), mọi cổng.
PRIVATE_ORIGIN_REGEX = (
    r"^https?://(localhost|127\.0\.0\.1|\[::1\]|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}"
    r"|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$"
)

SECURITY_HEADERS: list[tuple[bytes, bytes]] = [
    (b"x-content-type-options", b"nosniff"),
    (b"x-frame-options", b"SAMEORIGIN"),
    (b"referrer-policy", b"no-referrer"),
    (b"cross-origin-opener-policy", b"same-origin"),
]


def cors_options(raw: str | None) -> dict[str, Any]:
    """`CORS_ORIGINS` = "https://a.vn,https://b.vn" hoặc "*"; bỏ trống thì chỉ nhận localhost / IP nội bộ."""
    origins = [item.strip().rstrip("/") for item in (raw or "").split(",") if item.strip()]
    base: dict[str, Any] = {"allow_methods": ["*"], "allow_headers": ["*"]}
    if origins:
        return {**base, "allow_origins": origins}
    return {**base, "allow_origin_regex": PRIVATE_ORIGIN_REGEX}


class SecurityHeadersMiddleware:
    """ASGI thuần (không đệm body) để luồng SSE của AI Tutor vẫn chảy từng chữ."""

    def __init__(self, app: Any) -> None:
        self.app = app

    async def __call__(self, scope: dict[str, Any], receive: Any, send: Any) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_with_headers(message: dict[str, Any]) -> None:
            if message["type"] == "http.response.start":
                headers = list(message.get("headers", []))
                present = {name.lower() for name, _ in headers}
                headers.extend(item for item in SECURITY_HEADERS if item[0] not in present)
                message = {**message, "headers": headers}
            await send(message)

        await self.app(scope, receive, send_with_headers)
