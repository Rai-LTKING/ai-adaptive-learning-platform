import re

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.testclient import TestClient

from app.security import PRIVATE_ORIGIN_REGEX, SecurityHeadersMiddleware, cors_options


def test_cors_options_use_env_list_or_private_network():
    assert cors_options("https://lms.iuh.vn/, https://admin.iuh.vn")["allow_origins"] == ["https://lms.iuh.vn", "https://admin.iuh.vn"]
    default = cors_options(None)
    assert "allow_origins" not in default
    for origin in ("http://localhost:3000", "http://192.168.1.20:8081", "http://172.20.0.5"):
        assert re.match(PRIVATE_ORIGIN_REGEX, origin), origin
    for origin in ("https://evil.example", "http://172.40.0.5:3000", "http://localhost.evil.example"):
        assert not re.match(PRIVATE_ORIGIN_REGEX, origin), origin


def test_headers_and_cors_on_responses():
    app = FastAPI()
    app.add_middleware(CORSMiddleware, **cors_options("https://lms.iuh.vn"))
    app.add_middleware(SecurityHeadersMiddleware)

    @app.get("/ok")
    def ok():
        return {"ok": True}

    client = TestClient(app)
    allowed = client.get("/ok", headers={"Origin": "https://lms.iuh.vn"})
    assert allowed.headers["access-control-allow-origin"] == "https://lms.iuh.vn"
    assert allowed.headers["x-content-type-options"] == "nosniff"
    blocked = client.get("/ok", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in blocked.headers
