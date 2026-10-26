import jwt
import pytest
from fastapi import HTTPException

from app.config import get_settings
from app.deps.auth import current_user


async def test_first_login_temp_token_is_not_a_session():
    token = jwt.encode({"id": "u-1", "purpose": "FIRST_LOGIN_SETUP"}, get_settings().jwt_secret, algorithm="HS256")
    with pytest.raises(HTTPException) as caught:
        await current_user(f"Bearer {token}")
    assert caught.value.status_code == 403


async def test_missing_bearer_is_401():
    with pytest.raises(HTTPException) as caught:
        await current_user(None)
    assert caught.value.status_code == 401
