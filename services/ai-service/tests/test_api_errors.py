import jwt
import pytest
from fastapi import HTTPException

from app.config import get_settings
from app.deps.auth import current_user
from app.errors import validation_message


def test_validation_message_names_the_field():
    errors = [{"loc": ("body", "count"), "msg": "Input should be less than or equal to 10", "type": "less_than_equal"}]
    assert validation_message(errors) == "Dữ liệu không hợp lệ: Số câu — Input should be less than or equal to 10"


def test_validation_message_without_field_or_errors():
    assert validation_message([{"loc": ("body",), "msg": "Field required"}]) == "Dữ liệu không hợp lệ: Field required"
    assert validation_message([]) == "Dữ liệu gửi lên không hợp lệ."
    assert validation_message([{"loc": ("query", "unknown_field"), "msg": "bad"}]) == "Dữ liệu không hợp lệ: unknown_field — bad"


async def test_first_login_temp_token_is_not_a_session():
    token = jwt.encode({"id": "u-1", "purpose": "FIRST_LOGIN_SETUP"}, get_settings().jwt_secret, algorithm="HS256")
    with pytest.raises(HTTPException) as caught:
        await current_user(f"Bearer {token}")
    assert caught.value.status_code == 403


async def test_missing_bearer_is_401():
    with pytest.raises(HTTPException) as caught:
        await current_user(None)
    assert caught.value.status_code == 401
